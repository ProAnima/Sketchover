#!/usr/bin/env node
// Установщик для Windows: один файл Sketchover-Setup-<версия>.exe из ProAnima Setup, общего
// установщика студии (правило бренда inst-source). Сборку, упаковку и подпись ведёт общее ядро
// src-tauri/packaging (копия из ProAnima Brand); что в установщике, записано в
// src-tauri/installer/packaging.json и setup.toml, коммит бренда — в proanima-setup.json рядом.
// Собирается только на компьютере владельца, не в GitHub Actions.
//
//   node scripts/windows-setup.mjs [--brand <proanima-brand>] [--skip-app] [--no-sign] [--upload]
//
//   1. Собирает программу: tauri build --no-bundle (--skip-app — взять собранную раньше).
//   2. Собирает установщик: src-tauri/target/release/bundle/setup/.
//   3. Подписывает его для автообновления и проверяет, что ключ тот, которому верят установленные
//      копии. Пишет latest.json рядом: только windows-x86_64. --no-sign останавливается до этого.
//   4. --upload: кладёт установщик и подпись в черновик релиза v<версия> (его создаёт
//      release.yml по тегу) и дописывает windows-x86_64 в latest.json черновика.

import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { output, readArgs, readPin, readProduct, run } from '../src-tauri/packaging/lib.mjs';
import { signForUpdate } from '../src-tauri/packaging/minisign.mjs';
import { windowsSetup } from '../src-tauri/packaging/windows.mjs';

const REPO = 'ProAnima/Sketchover';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const config = join(root, 'src-tauri', 'installer', 'packaging.json');
const args = readArgs([config, ...process.argv.slice(2)], {
  flags: ['skip-app', 'no-sign', 'upload'],
  options: ['brand'],
  usage: 'usage: node scripts/windows-setup.mjs [--brand <path>] [--skip-app] [--no-sign] [--upload]',
});
if (args.upload && args['no-sign']) throw new Error('--upload needs the updater signature: drop --no-sign');
const product = readProduct(config);
const { version } = product;

// ----- 1. программа --------------------------------------------------------------------------
if (!args['skip-app']) {
  const tauriCli = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
  if (!existsSync(tauriCli)) throw new Error('no Tauri CLI: run npm ci first');
  console.log('Building Sketchover...');
  run(process.execPath, [tauriCli, 'build', '--no-bundle'], { cwd: root });
}

// ----- 2. установщик -------------------------------------------------------------------------
const setup = await windowsSetup({
  ...product.windows, root, brand: args.brand, pin: readPin(product.pin), manifest: product.setup, version, year: product.year,
});
if (args['no-sign']) process.exit(0);

// ----- 3. подпись для автообновления ---------------------------------------------------------
const signature = await signForUpdate(setup, version, product.update_key);
const tag = `v${version}`;
const windows = { signature, url: `https://github.com/${REPO}/releases/download/${tag}/${basename(setup)}` };
// Заметки — раздел версии из CHANGELOG.md, как у черновика релиза.
const changelog = await readFile(join(root, 'CHANGELOG.md'), 'utf8');
const section = changelog.split(/^## \[/m).find((part) => part.startsWith(`${version}]`));
const notes = section ? section.slice(section.indexOf('\n') + 1).trim() : '';
const latest = { version, notes, pub_date: new Date().toISOString(), platforms: { 'windows-x86_64': windows } };
const latestFile = join(dirname(setup), 'latest.json');
await writeFile(latestFile, `${JSON.stringify(latest, null, 2)}\n`);
console.log(`${latestFile}: windows-x86_64 only`);
if (!args.upload) process.exit(0);

// ----- 4. черновик релиза ---------------------------------------------------------------------
const view = JSON.parse(output('gh', ['release', 'view', tag, '--repo', REPO, '--json', 'isDraft,assets']));
if (!view.isDraft) throw new Error(`${tag} is already published: the installer goes into a draft only`);
const merged = await mkdtemp(join(tmpdir(), 'sketchover-latest-'));
let manifest = latest;
if (view.assets.some((a) => a.name === 'latest.json')) {
  run('gh', ['release', 'download', tag, '--repo', REPO, '--pattern', 'latest.json', '--dir', merged]);
  manifest = JSON.parse(await readFile(join(merged, 'latest.json'), 'utf8'));
  if (manifest.version !== version) throw new Error(`latest.json of ${tag} is for ${manifest.version}`);
  // Прежние записи NSIS и MSI больше не выпускаются.
  for (const platform of Object.keys(manifest.platforms)) {
    if (platform.startsWith('windows-')) delete manifest.platforms[platform];
  }
  manifest.platforms['windows-x86_64'] = windows;
}
await writeFile(join(merged, 'latest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
run('gh', ['release', 'upload', tag, setup, `${setup}.sig`, join(merged, 'latest.json'), '--repo', REPO, '--clobber']);
await rm(merged, { recursive: true, force: true });
console.log(`${tag}: ${basename(setup)}, its signature and latest.json (${Object.keys(manifest.platforms).join(', ')}) are in the draft`);
