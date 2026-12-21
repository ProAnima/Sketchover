// Установщик для Windows: ProAnima Setup, общий установщик студии (правило бренда `inst-source`,
// proanima-brand/setup), с вшитым Sketchover. Один файл
// src-tauri/target/release/bundle/setup/Sketchover-Setup-<версия>.exe. Что он делает для
// Sketchover, описано в src-tauri/installer/setup.toml.
//
//   node scripts/windows-setup.mjs [--brand <копия proanima-brand>] [--no-build]
//
// 1. программа (`tauri build --no-bundle`) в release; --no-build пропускает сборку, если
//    sketchover.exe уже собран;
// 2. ProAnima Setup из бренда на коммите из src-tauri/installer/proanima-setup.json, что бы ни
//    лежало в рабочей копии: `git archive` его setup/ в src-tauri/target/setup;
// 3. sketchover.exe, LICENSE и NOTICE упаковываются в него.
//
// Копия бренда — --brand, иначе PROANIMA_BRAND, иначе ./proanima-brand (туда её кладёт CI:
// .github/actions/proanima-setup), иначе ../proanima-brand. Репозиторий бренда закрытый.
// Подпись для обновлений (`tauri signer sign`) ставит release.yml, не этот скрипт.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'src-tauri', 'target');
const WORK = join(target, 'setup');

/** Коммит бренда, из которого собирается установщик. */
export const PIN = JSON.parse(readFileSync(join(root, 'src-tauri', 'installer', 'proanima-setup.json'), 'utf8'));
export const MANIFEST = join(root, 'src-tauri', 'installer', 'setup.toml');

/** Имя файла установщика (правило бренда `inst-file`). */
export const setupName = (version) => `Sketchover-Setup-${version}.exe`;

export function version() {
  return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
}

/** Год копирайта — как в bundle.copyright программы. */
export function year() {
  const { copyright } = JSON.parse(readFileSync(join(root, 'src-tauri', 'tauri.conf.json'), 'utf8')).bundle;
  const found = /© (\d{4}) ProAnima Studio/.exec(copyright ?? '');
  if (!found) throw new Error(`в bundle.copyright из tauri.conf.json нет года: ${copyright}`);
  return found[1];
}

function run(command, args, { env, capture = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    stdio: capture ? 'pipe' : 'inherit',
  });
  return { ok: result.status === 0, status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? String(result.error ?? '') };
}

/** Копия бренда, из которой брать ProAnima Setup, или null. */
export function findBrand(given) {
  const candidates = given ? [given] : [process.env.PROANIMA_BRAND, join(root, 'proanima-brand'), join(root, '..', 'proanima-brand')];
  for (const candidate of candidates.filter(Boolean).map((path) => resolve(path))) {
    if (existsSync(join(candidate, '.git'))) return candidate;
  }
  return null;
}

/**
 * setup/ закреплённого коммита, распакованный один раз в src-tauri/target/setup/brand-<коммит>:
 * каталог, в котором лежит setup/. Если коммита в копии нет, сначала забираем его.
 */
export function setupSource(brand) {
  const out = join(WORK, `brand-${PIN.commit.slice(0, 12)}`);
  if (existsSync(join(out, '.complete'))) return out;
  const has = () => run('git', ['-C', brand, 'cat-file', '-e', `${PIN.commit}^{commit}`], { capture: true }).ok;
  if (!has()) {
    run('git', ['-C', brand, 'fetch', '--quiet', 'origin', PIN.commit], { capture: true });
    if (!has()) throw new Error(`в ${brand} нет коммита ${PIN.commit} (бренд ${PIN.brand}): обновите копию бренда или передайте --brand`);
  }
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const archive = join(WORK, `brand-${PIN.commit.slice(0, 12)}.tar`);
  const archived = run('git', ['-C', brand, 'archive', '--format=tar', '-o', archive, PIN.commit, 'setup'], { capture: true });
  if (!archived.ok) throw new Error(`git archive: ${archived.stderr}`);
  // tar самой Windows: GNU tar из Git принял бы «C:» в пути за удалённый хост.
  const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  const extracted = run(tar, ['-xf', archive, '-C', out], { capture: true });
  rmSync(archive, { force: true });
  if (!extracted.ok) throw new Error(`tar: ${extracted.stderr}`);
  writeFileSync(join(out, '.complete'), `${PIN.commit}\n`);
  return out;
}

/** ProAnima Setup с вшитыми манифестом, версией и годом: программа без файлов продукта. */
export function buildSetup(source, { manifest = MANIFEST, version: v = version() } = {}) {
  const dir = join(WORK, 'build');
  const built = run('cargo', ['build', '--release', '--locked', '--manifest-path', join(source, 'setup', 'Cargo.toml'), '--target-dir', dir], {
    env: { PROANIMA_SETUP_MANIFEST: manifest, PROANIMA_SETUP_VERSION: v, PROANIMA_SETUP_YEAR: year() },
  });
  if (!built.ok) throw new Error('ProAnima Setup не собрался');
  return join(dir, 'release', 'proanima-setup.exe');
}

/** Все файлы из `stage`, дописанные к копии программы, — файл `out`. */
export function pack(program, stage, out) {
  mkdirSync(dirname(out), { recursive: true });
  rmSync(out, { force: true });
  // Упаковке права не нужны; переменная не даёт Windows всё равно их запросить.
  const packed = run(program, ['--pack', out, stage], { capture: true, env: { __COMPAT_LAYER: 'RunAsInvoker' } });
  if (!packed.ok || !existsSync(out)) throw new Error(`упаковка не удалась (код ${packed.status}): ${packed.stderr || packed.stdout}`);
  return out;
}

/** Файлы, которые везёт установщик, под именами, с которыми они ставятся. */
export function payload(release = join(target, 'release')) {
  return [
    [join(release, 'sketchover.exe'), 'sketchover.exe'],
    [join(root, 'LICENSE'), 'LICENSE.txt'],
    [join(root, 'NOTICE'), 'NOTICE.txt'],
  ];
}

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

function main() {
  if (process.platform !== 'win32') fail('установщик для Windows собирается на Windows');
  const args = process.argv.slice(2);
  const flag = args.indexOf('--brand');
  const brand = findBrand(flag >= 0 ? args[flag + 1] : undefined);
  if (!brand) fail('ProAnima Setup нужен бренд: положите копию ProAnima/proanima-brand рядом с этим репозиторием или передайте --brand <путь>');

  if (!args.includes('--no-build')) {
    const tauri = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
    if (!run(process.execPath, [tauri, 'build', '--no-bundle']).ok) fail('программа не собралась');
  }

  const stage = join(WORK, 'stage');
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  for (const [from, to] of payload()) {
    if (!existsSync(from)) fail(`нет ${from}: сначала соберите программу (без --no-build)`);
    copyFileSync(from, join(stage, to));
  }

  const out = join(target, 'release', 'bundle', 'setup', setupName(version()));
  try {
    pack(buildSetup(setupSource(brand)), stage, out);
  } catch (error) {
    fail(error.message);
  }
  console.log(`✔ ${out} (${(statSync(out).size / 1048576).toFixed(1)} МБ, ProAnima Setup из бренда ${PIN.brand})`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
