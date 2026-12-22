#!/usr/bin/env node
// The Linux packages, from any computer with Docker: builds the product in the shared builder
// (linux/Dockerfile), names the packages as the brand does, checks them (linux/check.sh) and writes
// SHA256SUMS.txt next to them. Rules: inst-linux, inst-file.
//
//   node linux.mjs <packaging.json> [--sign]    build; --sign writes <file>.sig for the updater
//   node linux.mjs <packaging.json> --shell     a shell in the builder, to look around
//   node linux.mjs <packaging.json> --clean     remove the product's image and volumes
//
// The files git knows, changed and new ones too, are copied into the container; the repository itself
// is mounted read-only. What Linux builds of its own (node_modules, target, downloads) lives in
// Docker volumes: it never mixes with this computer's, and the next build is incremental.
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND, fileName, output, readArgs, readProduct, run, start, text } from './lib.mjs';
import { staleFiles } from './files.mjs';
import { signForUpdate } from './minisign.mjs';

const here = dirname(fileURLToPath(import.meta.url));

/** The names the packages are published under: each format's own convention. */
export function packageNames({ brand, linux, version }) {
  // A pre-release sorts before its release: ~ in a .deb and an .rpm, where "-" ends the version.
  const system = version.replace('-', '~');
  return {
    deb: `${linux.package}_${system}_amd64.deb`,
    rpm: `${linux.package}-${system}-1.x86_64.rpm`,
    appimage: `${fileName(brand.name)}-${version}-x86_64.AppImage`,
  };
}

/** What `builder` in packaging.json means: folders in volumes, build arguments, the commands. */
export function buildPlan(product) {
  const { builder } = product.linux, target = builder?.target, dir = builder?.dir ?? '.';
  if (!['tauri', 'flutter'].includes(target)) throw new Error('linux.builder.target is tauri or flutter');
  const bundles = builder.bundles ?? ['deb', 'rpm', 'appimage'], unknown = bundles.filter((name) => !['deb', 'rpm', 'appimage'].includes(name));
  if (unknown.length) throw new Error(`linux.builder.bundles: ${unknown.join(', ')}`);
  if (target === 'flutter' && !builder.commands) throw new Error('linux.builder.commands is needed: Flutter packs nothing itself');
  const rust = builder.rust ?? (existsSync(join(product.root, 'rust-toolchain.toml')) ? /^channel\s*=\s*"([^"]+)"/m.exec(text(join(product.root, 'rust-toolchain.toml')))?.[1] : undefined);
  if (target === 'tauri' && !rust) throw new Error('linux.builder.rust is needed: the repository pins no toolchain');
  const tauri = builder.commands ? null : join(dir, 'src-tauri').replaceAll('\\', '/');
  return {
    target, bundles,
    args: { RUST_TOOLCHAIN: rust, PPA: builder.ppa?.join(' '), PACKAGES: builder.packages?.join(' ') },
    volumes: builder.volumes ?? (tauri ? [join(dir, 'node_modules').replaceAll('\\', '/'), `${tauri}/target`] : []),
    // Every command runs from the repository's root; packages end up in $RAW.
    commands: builder.commands ?? [
      `cd ${dir}`,
      'npm ci --no-audit --no-fund',
      'rm -rf src-tauri/target/release/bundle',
      `npx --no-install tauri build --bundles ${bundles.join(',')}`,
      'find src-tauri/target/release/bundle -maxdepth 2 -type f \\( -name "*.deb" -o -name "*.rpm" -o -name "*.AppImage" \\) -exec cp {} "$RAW" \\;',
    ],
  };
}

/**
 * What goes into the container, as two lists for tar: plain files and programs. A folder of Windows
 * mounted into Linux has the executable bit on everything, and so would every icon and licence in
 * the packages; the right modes are the ones git keeps.
 */
function sources(root) {
  const list = (...args) => output('git', ['-C', root, 'ls-files', '-z', ...args], { maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
  const programs = new Set(list('-s').filter((line) => line.startsWith('100755')).map((line) => line.slice(line.indexOf('\t') + 1)));
  const files = [...new Set(list('-co', '--exclude-standard'))].filter((path) => existsSync(join(root, path)));
  return { plain: files.filter((path) => !programs.has(path)), programs: files.filter((path) => programs.has(path)) };
}

export async function linuxPackages(product, mode = 'build') {
  const { linux, root, brand } = product, plan = buildPlan(product);
  const image = `proanima-linux-${product.id}`, volume = (path) => `${image}-${path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}`;
  const docker = (args, options) => run('docker', args, options);
  try { output('docker', ['version', '--format', '{{.Server.Version}}'], { stdio: 'pipe' }); } catch { throw new Error('Docker is not running: start Docker Desktop'); }
  const mounts = { ...Object.fromEntries(plan.volumes.map((path) => [volume(path), `/work/${path}`])), [volume('cache')]: '/cache' };
  if (mode === 'clean') {
    for (const [kind, name] of [...Object.keys(mounts).map((name) => ['volume', name]), ['image', image]]) {
      try { output('docker', [kind, 'rm', name], { stdio: 'pipe' }); console.log(`removed ${kind} ${name}`); } catch { console.log(`no ${kind} ${name}`); }
    }
    return [];
  }
  const stale = staleFiles(product);
  if (stale.length) throw new Error(`stale files, run node files.mjs first:\n  ${stale.join('\n  ')}`);

  // From stdin, without a context: nothing of the repository goes into the image, and a checkout
  // with CRLF makes the same one.
  docker(['build', '--target', plan.target, '-t', image, ...Object.entries(plan.args).filter(([, v]) => v).flatMap(([k, v]) => ['--build-arg', `${k}=${v}`]), '-'],
    { input: text(join(here, 'linux', 'Dockerfile')), stdio: ['pipe', 'inherit', 'inherit'] });
  const names = packageNames(product);
  const [git, common] = ['--absolute-git-dir', '--git-common-dir'].map((what) => output('git', ['-C', root, 'rev-parse', '--path-format=absolute', what]));
  const env = {
    // Shared downloads of cargo, npm and Tauri's AppImage tools.
    CARGO_HOME: '/cache/cargo', npm_config_cache: '/cache/npm', XDG_CACHE_HOME: '/cache/xdg', PUB_CACHE: '/cache/pub',
    // A build that asks git for its commit gets it, from a git worktree too: its .git names a path of
    // this computer. The mounted folder belongs to another user, which git would refuse.
    GIT_DIR: `/git/${relative(common, git)}`.replaceAll('\\', '/').replace(/\/$/, ''), GIT_WORK_TREE: '/work', GIT_OPTIONAL_LOCKS: '0',
    GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'safe.directory', GIT_CONFIG_VALUE_0: '*',
    RAW: '/tmp/raw', VERSION: product.version, SYSTEM_VERSION: product.version.replace('-', '~'), PRODUCT: brand.name, APP_ID: brand.app_id,
    PACKAGE: linux.package, COMMAND: linux.command, ICON: linux.icon, DESKTOP_ID: linux.desktop_id, PUBLISHER: BRAND.publisher,
    LICENCE: product.licence.id, ICON_SIZES: BRAND.linux.icons.join(' '), LICENCES: Object.keys(product.licence.files ?? {}).join(' '),
    BUNDLES: plan.bundles.join(' '), DEB: names.deb, RPM: names.rpm, APPIMAGE: names.appimage,
  };
  const lists = await mkdtemp(join(tmpdir(), 'proanima-linux-'));
  try {
    for (const [name, files] of Object.entries(sources(root))) await writeFile(join(lists, name), files.map((path) => `${path}\0`).join(''));
    const container = ['run', '--rm', '-v', `${root}:/source:ro`, '-v', `${common}:/git:ro`, '-v', `${lists}:/lists:ro`,
      ...Object.entries(mounts).flatMap(([name, path]) => ['-v', `${name}:${path}`]), ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`])];
    const prepare = ['set -euo pipefail', 'mkdir -p "$RAW"',
      'copy() { [ ! -s "/lists/$1" ] || tar -C /source --null --no-recursion --files-from="/lists/$1" --mode="$2" -cf - | tar -C /work --no-same-owner -xf -; }',
      'copy plain 644', 'copy programs 755'].join('\n');
    if (mode === 'shell') { docker([...container, '-it', image, 'bash', '-c', `${prepare}\nexec bash`]); return []; }
    await rm(linux.out, { recursive: true, force: true });
    await mkdir(linux.out, { recursive: true });
    const script = [prepare, '(', ...plan.commands, ')', text(join(here, 'linux', 'check.sh'))].join('\n');
    docker([...container, '-v', `${linux.out}:/out`, '-i', image, 'bash', '-s'], { input: script, stdio: ['pipe', 'inherit', 'inherit'] });
  } finally { await rm(lists, { recursive: true, force: true }); }
  const made = plan.bundles.map((name) => join(linux.out, names[name]));
  const lost = made.filter((file) => !existsSync(file));
  if (lost.length) throw new Error(`not built: ${lost.join(', ')} (in the folder: ${readdirSync(linux.out).join(', ')})`);
  return made;
}

await start(import.meta.url, async (argv) => {
  const args = readArgs(argv, { flags: ['sign', 'shell', 'clean'], usage: 'usage: node linux.mjs <packaging.json> [--sign | --shell | --clean]' });
  const product = readProduct(args._[0]);
  if (!product.linux) throw new Error(`${args._[0]} has no "linux"`);
  const made = await linuxPackages(product, args.shell ? 'shell' : args.clean ? 'clean' : 'build');
  for (const file of made) {
    if (args.sign) await signForUpdate(file, product.version, product.update_key);
    console.log(relative(product.root, file).replaceAll('\\', '/'));
  }
});
