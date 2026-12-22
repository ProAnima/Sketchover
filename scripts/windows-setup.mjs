#!/usr/bin/env node
// Установщик для Windows: один файл Sketchover-Setup-<версия>.exe из ProAnima Setup, общего
// установщика студии (proanima-brand/setup, правило бренда inst-source). Что он делает для
// Sketchover, записано в src-tauri/installer/setup.toml. Собирается только на компьютере
// владельца, не в GitHub Actions.
//
//   node scripts/windows-setup.mjs [--brand <proanima-brand>] [--skip-app] [--no-sign] [--upload]
//
//   1. Собирает программу: tauri build --no-bundle (--skip-app — взять собранную раньше).
//   2. Достаёт setup/ бренда на закреплённом коммите SETUP_COMMIT (git archive, без правок в
//      checkout бренда) и собирает его с манифестом, значком, версией и годом копирайта.
//   3. Упаковывает программу, LICENSE и NOTICE: src-tauri/target/release/bundle/setup/.
//   4. Подписывает файл для автообновления (minisign, .sig) и проверяет, что ключ тот, которому
//      верят установленные копии (plugins.updater.pubkey). Ключ — TAURI_SIGNING_PRIVATE_KEY
//      (текст или путь), иначе ~/.tauri/sketchover-updater.key; пароль —
//      TAURI_SIGNING_PRIVATE_KEY_PASSWORD, иначе ~/.tauri/sketchover-updater.password.
//      Пишет latest.json рядом: только windows-x86_64.
//   5. --upload: кладёт установщик и подпись в черновик релиза v<версия> (его создаёт
//      release.yml по тегу) и дописывает windows-x86_64 в latest.json черновика.
//
// Checkout бренда: --brand, иначе PROANIMA_BRAND, иначе proanima-brand рядом с репозиторием.

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// ProAnima Brand 2.17.0: ProAnima Setup на 11 языках, три компоновки окна (layout), ключи
// tauri-plugin-updater (с /R программа запускается снова и после неудачного обновления),
// правила inst-*. Удаление не трогает файлы человека, если они лежали в папке до установки.
// Сменить установщик — сначала изменение в setup/ бренда, затем новый коммит здесь.
const SETUP_COMMIT = '6304cdc4c252fc733ddde38df53322d684f26da4';
const REPO = 'ProAnima/Sketchover';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const option = (flag) => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
};
const known = ['--brand', '--skip-app', '--no-sign', '--upload'];
for (const [i, a] of args.entries()) {
  if (!known.includes(a) && args[i - 1] !== '--brand') throw new Error(`unknown argument ${a}\nusage: node scripts/windows-setup.mjs [--brand <path>] [--skip-app] [--no-sign] [--upload]`);
}
if (process.platform !== 'win32') throw new Error('the Windows installer is built on Windows');
if (has('--upload') && has('--no-sign')) throw new Error('--upload needs the updater signature: drop --no-sign');

const run = (program, argv, options = {}) => execFileSync(program, argv, { stdio: 'inherit', ...options });
const output = (program, argv, options = {}) => execFileSync(program, argv, { encoding: 'utf8', ...options }).trim();

const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const conf = JSON.parse(readFileSync(join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'));
// Год строки копирайта — тот же, что в «О программе» (bundle.copyright, name.copyright бренда).
const year = /© (\d{4}) ProAnima Studio/.exec(conf.bundle.copyright ?? '')?.[1];
if (!year) throw new Error('no "© <year> ProAnima Studio" in bundle.copyright of tauri.conf.json');
const pubkey = conf.plugins?.updater?.pubkey?.trim();
if (!pubkey) throw new Error('plugins.updater.pubkey in tauri.conf.json is empty: installed copies would refuse the update');

// Бренд — рядом с основной копией репозитория (и из git worktree тоже).
const common = output('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root });
const brand = resolve(option('--brand') ?? process.env.PROANIMA_BRAND ?? join(dirname(dirname(common)), 'proanima-brand'));
try {
  output('git', ['-C', brand, 'cat-file', '-e', `${SETUP_COMMIT}^{commit}`], { stdio: 'pipe' });
} catch {
  throw new Error(`${brand} has no commit ${SETUP_COMMIT}: check out ProAnima/proanima-brand there and run git fetch, or pass --brand <path>`);
}

const work = join(root, 'src-tauri', 'target', 'proanima-setup');
const tauriCli = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
if (!existsSync(tauriCli)) throw new Error('no Tauri CLI: run npm ci first');

// ----- 1. программа --------------------------------------------------------------------------
if (!has('--skip-app')) {
  console.log('Building Sketchover...');
  run(process.execPath, [tauriCli, 'build', '--no-bundle'], { cwd: root });
}
const app = join(root, 'src-tauri', 'target', 'release', 'sketchover.exe');
if (!existsSync(app)) throw new Error(`${app} is missing: build without --skip-app`);
const stage = join(work, 'stage');
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const [from, to] of [[app, 'sketchover.exe'], [join(root, 'LICENSE'), 'LICENSE.txt'], [join(root, 'NOTICE'), 'NOTICE.txt']]) {
  copyFileSync(from, join(stage, to));
}

// ----- 2. ProAnima Setup на закреплённом коммите ---------------------------------------------
const source = join(work, 'source');
rmSync(source, { recursive: true, force: true });
mkdirSync(source, { recursive: true });
run('git', ['-C', brand, 'archive', '--format=tar', '-o', join(source, 'setup.tar'), SETUP_COMMIT, 'setup']);
// Имя архива без диска: tar из Git for Windows принял бы «D:» за адрес другого компьютера.
run('tar', ['-xf', 'setup.tar'], { cwd: source });
rmSync(join(source, 'setup.tar'));
console.log(`Building ProAnima Setup (brand ${SETUP_COMMIT.slice(0, 8)}) for Sketchover ${version}...`);
run('cargo', ['build', '--release', '--locked', '--manifest-path', join(source, 'setup', 'Cargo.toml'), '--target-dir', join(work, 'target')], {
  env: {
    ...process.env,
    PROANIMA_SETUP_MANIFEST: join(root, 'src-tauri', 'installer', 'setup.toml'),
    PROANIMA_SETUP_VERSION: version,
    PROANIMA_SETUP_YEAR: year,
  },
});

// ----- 3. упаковка ---------------------------------------------------------------------------
const name = `Sketchover-Setup-${version}.exe`;
const dist = join(root, 'src-tauri', 'target', 'release', 'bundle', 'setup');
const setup = join(dist, name);
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
// Упаковке права не нужны; RunAsInvoker — на случай манифеста с установкой для всех.
run(join(work, 'target', 'release', 'proanima-setup.exe'), ['--pack', setup, stage], {
  env: { ...process.env, __COMPAT_LAYER: 'RunAsInvoker' },
});
const said = output(setup, ['--version']);
if (said !== `Sketchover ${version}`) throw new Error(`${name} --version says "${said}"`);
console.log(`${setup} (${(statSync(setup).size / 1048576).toFixed(1)} MB)`);
if (has('--no-sign')) process.exit(0);

// ----- 4. подпись для автообновления ---------------------------------------------------------
const keyFile = join(homedir(), '.tauri', 'sketchover-updater.key');
const passwordFile = join(homedir(), '.tauri', 'sketchover-updater.password');
const key = process.env.TAURI_SIGNING_PRIVATE_KEY || (existsSync(keyFile) ? readFileSync(keyFile, 'utf8').trim() : '');
if (!key) throw new Error(`no updater key: set TAURI_SIGNING_PRIVATE_KEY or put the key in ${keyFile}`);
const password = process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? (existsSync(passwordFile) ? readFileSync(passwordFile, 'utf8').trim() : '');
// --app-version вписывает версию в подпись: апдейтер сверяет её с объявленной (защита от подмены
// файла другой версией).
run(process.execPath, [tauriCli, 'signer', 'sign', '--app-version', version, setup], {
  cwd: root,
  env: { ...process.env, TAURI_SIGNING_PRIVATE_KEY: key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password },
});
const signature = readFileSync(`${setup}.sig`, 'utf8').trim();
// Подпись и открытый ключ — base64 текста minisign; во второй строке после двух байт алгоритма
// лежит 8-байтный номер ключа. Чужой ключ дал бы выпуск, который ни одна копия не примет.
const keyId = (base64) => {
  const text = Buffer.from(base64.trim(), 'base64').toString('utf8');
  return Buffer.from(text.split(/\r?\n/)[1].trim(), 'base64').subarray(2, 10).toString('hex');
};
if (keyId(signature) !== keyId(pubkey)) {
  rmSync(`${setup}.sig`);
  throw new Error(`signed with key ${keyId(signature)}, but installed copies trust ${keyId(pubkey)} (plugins.updater.pubkey)`);
}
console.log(`Updater signature: key ${keyId(signature)} matches plugins.updater.pubkey`);

const tag = `v${version}`;
const url = `https://github.com/${REPO}/releases/download/${tag}/${name}`;
const windows = { signature, url };
// Заметки — раздел версии из CHANGELOG.md, как у черновика релиза.
const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
const section = changelog.split(/^## \[/m).find((part) => part.startsWith(`${version}]`));
const notes = section ? section.slice(section.indexOf('\n') + 1).trim() : '';
const latest = { version, notes, pub_date: new Date().toISOString(), platforms: { 'windows-x86_64': windows } };
writeFileSync(join(dist, 'latest.json'), `${JSON.stringify(latest, null, 2)}\n`);
console.log(`${join(dist, 'latest.json')}: windows-x86_64 only`);
if (!has('--upload')) process.exit(0);

// ----- 5. черновик релиза ---------------------------------------------------------------------
const view = JSON.parse(output('gh', ['release', 'view', tag, '--repo', REPO, '--json', 'isDraft,assets']));
if (!view.isDraft) throw new Error(`${tag} is already published: the installer goes into a draft only`);
const merged = join(tmpdir(), `sketchover-latest-${process.pid}`);
rmSync(merged, { recursive: true, force: true });
mkdirSync(merged);
let manifest = latest;
if (view.assets.some((a) => a.name === 'latest.json')) {
  run('gh', ['release', 'download', tag, '--repo', REPO, '--pattern', 'latest.json', '--dir', merged]);
  manifest = JSON.parse(readFileSync(join(merged, 'latest.json'), 'utf8'));
  if (manifest.version !== version) throw new Error(`latest.json of ${tag} is for ${manifest.version}`);
  // Прежние записи NSIS и MSI больше не выпускаются.
  for (const platform of Object.keys(manifest.platforms)) {
    if (platform.startsWith('windows-')) delete manifest.platforms[platform];
  }
  manifest.platforms['windows-x86_64'] = windows;
}
writeFileSync(join(merged, 'latest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
run('gh', ['release', 'upload', tag, setup, `${setup}.sig`, join(merged, 'latest.json'), '--repo', REPO, '--clobber']);
rmSync(merged, { recursive: true, force: true });
console.log(`${tag}: ${name}, its signature and latest.json (${Object.keys(manifest.platforms).join(', ')}) are in the draft`);
