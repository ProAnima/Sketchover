// Установщик для Windows — ProAnima Setup (правило бренда `inst-source`) с вшитым
// src-tauri/installer/setup.toml (scripts/windows-setup.mjs). Здесь манифест сверяется с
// программой. С PROANIMA_SETUP_E2E=1 на Windows с копией бренда настоящий установщик ставит,
// обновляет прежнюю копию от NSIS и удаляет программу в песочнице Setup (PROANIMA_SETUP_SANDBOX:
// папки внутри одной тестовой, реестр в HKCU\Software\ProAnimaSetupTest, команды записываются,
// а не выполняются). Сборка Setup занимает минуты, поэтому в обычном `npm test` этой части нет;
// её гоняет release.yml перед загрузкой установщика.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { LANGUAGES } from '../src/brand/pa-lang.js';
import { withWindows } from '../scripts/updater-json.mjs';
import { MANIFEST, PIN, buildSetup, findBrand, pack, payload, setupName, setupSource, version } from '../scripts/windows-setup.mjs';

const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
// Как в рабочей копии: на Windows могут быть CRLF.
const manifest = readFileSync(MANIFEST, 'utf8').replace(/\r\n/g, '\n');
const CODES = LANGUAGES.map((lang) => (typeof lang === 'string' ? lang : lang.code));

/** Манифест как пары [заголовок, строки]: TOML ровно настолько, насколько нужно проверкам. */
function sections(text) {
  const out = [['', []]];
  for (const line of text.split('\n')) {
    const header = /^\[\[?([^\]]+)\]\]?\s*$/.exec(line);
    if (header) out.push([header[1], []]);
    else if (line.trim() && !line.trimStart().startsWith('#')) out.at(-1)[1].push(line);
  }
  return out;
}
const value = (lines, key) => {
  const found = lines.find((line) => line.startsWith(`${key} = `));
  return found ? JSON.parse(found.slice(key.length + 3).replace(/^'(.*)'$/, (_, raw) => JSON.stringify(raw))) : undefined;
};
const all = sections(manifest);
const section = (name) => all.filter(([header]) => header === name).map(([, lines]) => lines);
const TEXTS = new Set(['tagline', 'point.text', 'finish', 'finish_update', 'stopping', 'toggle.label', 'toggle.hint', 'uninstall.data.label', 'uninstall.data.hint']);

test('установщик для Windows — ProAnima Setup с закреплённого коммита бренда, NSIS больше нет', () => {
  assert.match(PIN.commit, /^[0-9a-f]{40}$/, 'целый коммит, не ветка');
  assert.match(PIN.brand, /^\d+\.\d+\.\d+$/);
  const action = readFileSync('.github/actions/proanima-setup/action.yml', 'utf8');
  assert.match(action, /src-tauri\/installer\/proanima-setup\.json/, 'CI берёт коммит из этого файла');
  assert.match(action, /repository: ProAnima\/proanima-brand/);
  assert.match(action, /sparse-checkout: setup/);
  assert.equal(conf.bundle.windows, undefined, 'настроек NSIS нет');
  assert.ok(!conf.bundle.targets.some((t) => t === 'nsis' || t === 'msi'), 'Tauri не собирает установщик для Windows');
  for (const gone of ['nsis-sidebar.bmp', 'nsis-header.bmp']) assert.ok(!existsSync(join('src-tauri', 'installer', gone)), `${gone} удалён`);
  assert.equal(setupName('1.2.3'), 'Sketchover-Setup-1.2.3.exe', 'один файл <Имя>-Setup-<версия>.exe (inst-file)');
  // Обновлятор запускает установщик с ключами NSIS (/P /UPDATE /R /ARGS), Setup их понимает.
  assert.equal(conf.plugins.updater.windows.installMode, 'passive');
  assert.match(readFileSync('.github/workflows/release.yml', 'utf8'), /tauri signer sign --app-version /, 'подпись называет версию, как у сборок Tauri');
  assert.deepEqual(payload().map(([, name]) => name), ['sketchover.exe', 'LICENSE.txt', 'NOTICE.txt'], 'Apache-2.0: лицензия и NOTICE едут с программой');
});

test('манифест: id бренда, языки и тексты интерфейса, имена программы', () => {
  const head = all[0][1];
  assert.equal(value(head, 'schema'), 2, 'схема 2: имя и палитра из бренда (inst-brand)');
  assert.equal(value(head, 'id'), 'sketchover');
  assert.equal(value(head, 'name'), undefined, 'имя — из бренда');
  assert.doesNotMatch(manifest, /^palette = /m, 'палитра тоже');
  assert.equal(value(head, 'scope'), 'user', 'только для себя, без прав администратора, как ставил NSIS');
  const cargo = readFileSync('src-tauri/Cargo.toml', 'utf8');
  assert.equal(value(head, 'main_exe'), `${/^name = "([^"]+)"/m.exec(cargo)[1]}.exe`);
  assert.deepEqual(JSON.parse(/^languages = (\[.*\])$/m.exec(manifest)[1]), CODES, 'языки интерфейса в его порядке');
  for (const [name, lines] of all.filter(([header]) => TEXTS.has(header))) {
    assert.deepEqual(lines.map((line) => /^([\w-]+) = /.exec(line)?.[1]), CODES, `[${name}] на всех языках по порядку`);
    for (const line of lines) {
      assert.doesNotMatch(line, /!/, `[${name}] без восклицательных знаков`);
      assert.doesNotMatch(line, /—/, `[${name}] без длинных тире`);
    }
  }
  assert.ok(section('point').length <= 4, 'в окне место для четырёх пунктов');
  assert.equal(value(section('theme')[0], 'mode'), 'dark', 'у Sketchover только тёмная тема');
  assert.equal(value(section('prereq')[0], 'id'), 'webview2');
  const data = section('uninstall.data')[0].join('\n');
  assert.ok(data.includes(`'{appdata}\\${conf.identifier}', '{localappdata}\\${conf.identifier}'`), 'настройки и данные окна');
});

test('копия 0.6.1 и раньше от NSIS обновляется на месте, автозапуск остаётся (inst-update)', () => {
  const uninstall = section('uninstall')[0];
  // Ключ удаления NSIS из Tauri — имя продукта. Тот же ключ делает копию своей прежней.
  assert.equal(value(uninstall, 'key'), conf.productName);
  assert.equal(value(uninstall, 'exe'), 'uninstall.exe', 'деинсталлятор NSIS заменяется своим');
  // [migrate] запустил бы деинсталлятор NSIS без /UPDATE, а тот удаляет запись автозапуска.
  assert.equal(section('migrate').length, 0);
  const keys = section('detect.values').map((lines) => value(lines, 'key'));
  assert.deepEqual(keys, [`Software\\ProAnima Studio\\${conf.productName}`, `Software\\ProAnimaStudio\\${conf.productName}`]);
  const cleaned = section('cleanup.registry').map((lines) => value(lines, 'key'));
  for (const key of keys) assert.ok(cleaned.includes(key), `${key} убирается после установки`);
  // Запись автозапуска делает tauri-plugin-autostart под именем продукта; удаление её убирает.
  const run = section('uninstall.registry').find((lines) => value(lines, 'key').endsWith('\\CurrentVersion\\Run'));
  assert.equal(value(run, 'name'), conf.productName);
  assert.match(readFileSync('src-tauri/src/lib.rs', 'utf8'), /tauri_plugin_autostart::init\(/);
  const desktop = section('toggle').find((lines) => value(lines, 'id') === 'desktop');
  assert.equal(value(desktop, 'silent'), 'keep', 'тихое обновление не возвращает удалённый ярлык');
});

test('macOS и Linux: те же имя, копирайт и фраза о продукте, что у установщика для Windows (inst-brand)', () => {
  const dmg = conf.bundle.macOS.dmg;
  const png = readFileSync(join('src-tauri', dmg.background));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [dmg.windowSize.width, dmg.windowSize.height], 'фон во всё окно, рисует scripts/dmg-background.py');
  const tagline = section('tagline')[0];
  // Коды языков в .desktop — локали POSIX.
  const POSIX = { 'pt-BR': 'pt_BR', 'zh-Hans': 'zh_CN' };
  for (const format of ['deb', 'rpm']) {
    const linux = conf.bundle.linux[format];
    const desktop = readFileSync(join('src-tauri', linux.desktopTemplate), 'utf8');
    for (const code of CODES.filter((c) => c !== 'en')) {
      assert.ok(desktop.includes(`\nComment[${POSIX[code] ?? code}]=${value(tagline, code)}\n`), `${format}: описание в меню на ${code}`);
    }
    assert.ok(Object.values(linux.files).includes('../NOTICE'), `${format}: копирайт и сторонние лицензии`);
    assert.ok(Object.values(linux.files).includes('../LICENSE'), `${format}: лицензия`);
  }
  assert.match(readFileSync('NOTICE', 'utf8'), new RegExp(`^${conf.productName}\n${conf.bundle.copyright}\n`));
  assert.ok(conf.bundle.icon.includes('icons/icon.png'), 'значок 512 px для пакетов Linux');
});

test('latest.json: одна запись Windows на установщик, остальные как есть', () => {
  const base = 'https://github.com/ProAnima/Sketchover/releases/latest/download/';
  const latest = {
    version: '0.7.0',
    platforms: {
      'windows-x86_64': { signature: 'old', url: `${base}Sketchover_0.7.0_x64-setup.exe` },
      'windows-x86_64-nsis': { signature: 'old', url: `${base}Sketchover_0.7.0_x64-setup.exe` },
      'linux-x86_64': { signature: 'l', url: `${base}Sketchover_0.7.0_amd64.AppImage` },
      'darwin-universal': { signature: 'm', url: `${base}Sketchover_universal.app.tar.gz` },
    },
  };
  const next = withWindows(latest, { name: 'Sketchover-Setup-0.7.0.exe', signature: 'new\n' });
  assert.deepEqual(Object.keys(next.platforms).sort(), ['darwin-universal', 'linux-x86_64', 'windows-x86_64']);
  assert.deepEqual(next.platforms['windows-x86_64'], { signature: 'new', url: `${base}Sketchover-Setup-0.7.0.exe` });
  assert.equal(next.version, '0.7.0');
  assert.throws(() => withWindows(latest, { name: 'x.exe', signature: ' ' }), /пустой/);
});

// ---------------------------------------------------------------------------------------------
// Настоящий установщик в песочнице Setup.

const brand = process.platform === 'win32' ? findBrand() : null;
const skip =
  process.platform !== 'win32' ? 'только Windows'
  : !process.env.PROANIMA_SETUP_E2E ? 'PROANIMA_SETUP_E2E=1 собирает ProAnima Setup (минуты)'
  : !brand && 'нужна копия ProAnima/proanima-brand рядом с репозиторием (CI: .github/actions/proanima-setup)';

/** Ключ реестра песочницы: имя её папки и FNV-1a всего пути (setup/src/sys.rs). */
function sandboxKey(dir) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of Buffer.from(dir.toLowerCase(), 'utf8')) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return `Software\\ProAnimaSetupTest\\${basename(dir)}-${(hash & 0xffffffffn).toString(16).padStart(8, '0')}`;
}

/** Реестр песочницы через PowerShell: HKCU (и HKLM для WebView2) так, как его видит установщик. */
function registry(sandbox) {
  const base = sandboxKey(sandbox);
  const ps = (script) => {
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const q = (text) => text.replace(/'/g, "''");
  const key = (name, hive = 'HKCU') => q(`${base}\\${hive}\\${name}`);
  // .NET: пустое имя — значение ключа по умолчанию, в нём NSIS хранит папку.
  const open = (name) => `[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${key(name)}')`;
  return {
    write: (name, field, data, hive) => ps(`[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('${key(name, hive)}').SetValue('${q(field)}', '${q(data)}')`),
    read: (name, field) => ps(`[Console]::OutputEncoding = [Text.Encoding]::UTF8; $k = ${open(name)}; if ($k) { $k.GetValue('${q(field)}') }`),
    has: (name) => ps(`$null -ne ${open(name)}`) === 'True',
    drop: () => spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Remove-Item -LiteralPath 'HKCU:\\${base}' -Recurse -ErrorAction SilentlyContinue`]),
  };
}

const ENTRY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Sketchover';
const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const WEBVIEW2 = 'SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';

test('ProAnima Setup ставит, обновляет прежнюю копию от NSIS и удаляет Sketchover (песочница)', { skip, timeout: 1_800_000 }, (t) => {
  const program = buildSetup(setupSource(brand));
  const work = mkdtempSync(join(tmpdir(), 'sketchover-setup-'));
  const sandboxes = [];
  t.after(() => {
    for (const sandbox of sandboxes) registry(sandbox).drop();
    rmSync(work, { recursive: true, force: true });
  });

  // Программа — заглушка: установщик копирует файлы и не запускает их.
  const stage = join(work, 'stage');
  mkdirSync(stage);
  for (const [from, name] of payload()) writeFileSync(join(stage, name), name.endsWith('.exe') ? `new ${name}` : readFileSync(from));
  const setup = pack(program, stage, join(work, setupName(version())));
  const start = (exe, sandbox, args, status = 0) => {
    const result = spawnSync(exe, args, { encoding: 'utf8', env: { ...process.env, PROANIMA_SETUP_SANDBOX: sandbox }, timeout: 120_000 });
    assert.equal(result.status, status, `${basename(exe)} ${args.join(' ')}: ${result.stderr}${result.stdout}`);
    const log = join(sandbox, 'commands.log');
    const text = existsSync(log) ? readFileSync(log, 'utf8') : '';
    rmSync(log, { force: true });
    return text;
  };
  /** Отдельный компьютер: песочница с WebView2. */
  const computer = (name) => {
    const sandbox = join(work, name);
    sandboxes.push(sandbox);
    const reg = registry(sandbox);
    reg.write(WEBVIEW2, 'pv', '131.0.2903.70', 'HKLM');
    return [sandbox, reg];
  };

  // ---- новая установка, тихо: файлы, ярлыки, запись в «Приложениях»
  const [fresh, reg] = computer('fresh');
  let log = start(setup, fresh, ['/S']);
  const dir = join(fresh, 'LocalAppData', 'Programs', 'Sketchover');
  assert.deepEqual(readdirSync(dir).sort(), ['LICENSE.txt', 'NOTICE.txt', 'sketchover.exe', 'uninstall.exe']);
  for (const place of ['StartMenu', 'Desktop']) assert.ok(existsSync(join(fresh, place, 'Sketchover.lnk')), `ярлык: ${place}`);
  assert.equal(reg.read(ENTRY, 'DisplayName'), 'Sketchover');
  assert.equal(reg.read(ENTRY, 'DisplayVersion'), version());
  assert.equal(reg.read(ENTRY, 'Publisher'), 'ProAnima Studio');
  assert.equal(reg.read(ENTRY, 'InstallLocation'), dir);
  assert.doesNotMatch(log, /^launch /m, 'тихая установка без /R ничего не запускает');

  // ---- удаление: файлы, ярлыки, запись и автозапуск уходят, настройки остаются
  reg.write(RUN, 'Sketchover', `"${join(dir, 'sketchover.exe')}" --hidden`);
  const settings = join(fresh, 'AppData', 'studio.proanima.sketchover');
  mkdirSync(settings, { recursive: true });
  writeFileSync(join(settings, 'settings.json'), '{}');
  log = start(join(dir, 'uninstall.exe'), fresh, ['--uninstall', '/S']);
  assert.ok(!reg.has(ENTRY), 'записи нет');
  assert.equal(reg.read(RUN, 'Sketchover'), '', 'автозапуска нет');
  for (const place of ['StartMenu', 'Desktop']) assert.ok(!existsSync(join(fresh, place, 'Sketchover.lnk')), `ярлыка нет: ${place}`);
  assert.ok(existsSync(join(settings, 'settings.json')), 'настройки остаются, пока их не попросили удалить');
  assert.match(log, /^remove-after-exit .*uninstall\.exe .*Sketchover whole$/m, 'папка уходит, когда деинсталлятор выйдет');

  // ---- копия от NSIS (0.6.1 и раньше), обновление из программы: те же ключи, что пишет NSIS из Tauri
  const [old, reg06] = computer('nsis-0.6.0');
  const mine = join(old, 'LocalAppData', 'Sketchover');
  mkdirSync(mine, { recursive: true });
  writeFileSync(join(mine, 'sketchover.exe'), '0.6.0');
  writeFileSync(join(mine, 'uninstall.exe'), 'nsis');
  mkdirSync(join(old, 'Desktop'), { recursive: true });
  writeFileSync(join(old, 'Desktop', 'Sketchover.lnk'), 'nsis');
  reg06.write(ENTRY, 'DisplayName', 'Sketchover');
  reg06.write(ENTRY, 'DisplayVersion', '0.6.0');
  reg06.write(ENTRY, 'MainBinaryName', 'sketchover.exe');
  reg06.write(ENTRY, 'InstallLocation', `"${mine}"`);
  reg06.write(ENTRY, 'UninstallString', `"${join(mine, 'uninstall.exe')}"`);
  for (const publisher of ['ProAnima Studio', 'ProAnimaStudio']) {
    reg06.write(`Software\\${publisher}\\Sketchover`, '', mine);
    reg06.write(`Software\\${publisher}\\Sketchover`, 'Installer Language', '1049');
  }
  reg06.write('Software\\ProAnima Studio\\Kodeks Nexus', '', 'C:\\elsewhere');
  const autostart = `"${join(mine, 'sketchover.exe')}" --hidden`;
  reg06.write(RUN, 'Sketchover', autostart);
  // Так его запускает tauri-plugin-updater при installMode passive из копии с --hidden.
  log = start(setup, old, ['/P', '/UPDATE', '/R', '/ARGS', '--hidden']);
  assert.doesNotMatch(log, /uninstall\.exe/, `деинсталлятор NSIS не запускается: ${log}`);
  assert.equal(readFileSync(join(mine, 'sketchover.exe'), 'utf8'), 'new sketchover.exe', 'обновлена в своей папке');
  assert.notEqual(readFileSync(join(mine, 'uninstall.exe'), 'utf8'), 'nsis', 'деинсталлятор теперь свой');
  assert.ok(!existsSync(join(old, 'LocalAppData', 'Programs', 'Sketchover')), 'второй копии нет');
  assert.equal(reg06.read(ENTRY, 'InstallLocation'), mine);
  assert.equal(reg06.read(ENTRY, 'DisplayVersion'), version());
  assert.match(reg06.read(ENTRY, 'UninstallString'), /uninstall\.exe" --uninstall$/);
  assert.equal(reg06.read(RUN, 'Sketchover'), autostart, 'автозапуск остался как был');
  assert.ok(existsSync(join(old, 'Desktop', 'Sketchover.lnk')), 'ярлык на рабочем столе остался');
  assert.ok(!reg06.has('Software\\ProAnima Studio\\Sketchover') && !reg06.has('Software\\ProAnimaStudio'), 'следы NSIS убраны');
  assert.ok(reg06.has('Software\\ProAnima Studio\\Kodeks Nexus'), 'чужие ключи издателя не тронуты');
  assert.match(log, /^end-processes sketchover\.exe$/m);
  assert.ok(log.trimEnd().endsWith(`launch ${join(mine, 'sketchover.exe')}`), `и снова запущена (/R): ${log}`);

  // ---- копия без записи об удалении находится по папке, которую запомнил NSIS
  const [lost, regLost] = computer('nsis-no-entry');
  const kept = join(lost, 'LocalAppData', 'Sketchover');
  mkdirSync(kept, { recursive: true });
  writeFileSync(join(kept, 'sketchover.exe'), '0.5.1');
  regLost.write('Software\\ProAnimaStudio\\Sketchover', '', kept);
  start(setup, lost, ['/S']);
  assert.equal(readFileSync(join(kept, 'sketchover.exe'), 'utf8'), 'new sketchover.exe');
  assert.equal(regLost.read(ENTRY, 'InstallLocation'), kept);
  assert.ok(!existsSync(join(lost, 'LocalAppData', 'Programs', 'Sketchover')));
});
