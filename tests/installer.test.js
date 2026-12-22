// Установщики трёх систем (правила бренда inst-*): манифест ProAnima Setup для Windows сверяется
// с программой, образ .dmg и пакеты Linux — с манифестом. Сами установщики проверяют запуском
// scripts/windows-setup.mjs, setup/ бренда и smoke.yml.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGUAGES as CODES } from '../src/brand/pa-lang.js';

// Как в рабочей копии: на Windows могут быть CRLF.
const read = (...path) => readFileSync(join(...path), 'utf8').replace(/\r\n/g, '\n');
const conf = JSON.parse(read('src-tauri', 'tauri.conf.json'));
const manifest = read('src-tauri', 'installer', 'setup.toml');

/** Манифест как пары [заголовок, строки]: TOML ровно настолько, насколько нужно проверкам. */
const sections = [['', []]];
for (const line of manifest.split('\n')) {
  const header = /^\[\[?([^\]]+)\]\]?\s*$/.exec(line);
  if (header) sections.push([header[1], []]);
  else if (line.trim() && !line.trimStart().startsWith('#')) sections.at(-1)[1].push(line);
}
const section = (name) => sections.filter(([header]) => header === name).map(([, lines]) => lines);
const value = (lines, key) => {
  const raw = lines.find((line) => line.startsWith(`${key} = `))?.slice(key.length + 3);
  return raw === undefined ? undefined : raw.startsWith("'") ? raw.slice(1, -1) : JSON.parse(raw);
};

test('Windows: манифест называет продукт, остальное берёт из бренда (inst-brand)', () => {
  const [head] = section('');
  assert.equal(value(head, 'schema'), 2);
  assert.equal(value(head, 'id'), 'sketchover');
  assert.equal(value(head, 'name'), undefined, 'имя — из бренда');
  assert.equal(value(section('theme')[0], 'palette'), undefined, 'палитра — из бренда');
  assert.equal(value(head, 'scope'), 'user', 'без прав администратора');
  assert.equal(value(head, 'main_exe'), `${/^name = "([^"]+)"/m.exec(read('src-tauri', 'Cargo.toml'))[1]}.exe`);
  assert.equal(value(section('prereq')[0], 'id'), 'webview2', 'без WebView2 окно программы не откроется');
  assert.match(read('scripts', 'windows-setup.mjs'), /SETUP_COMMIT = '[0-9a-f]{40}'/, 'целый коммит бренда, не ветка');
});

test('Windows: окно установки говорит на всех языках интерфейса (inst-l10n)', () => {
  assert.deepEqual(value(section('')[0], 'languages'), CODES);
  for (const name of ['tagline', 'point.text', 'finish', 'uninstall.data.hint']) {
    assert.ok(section(name).length, name);
    for (const lines of section(name)) assert.deepEqual(lines.map((line) => line.split(' = ')[0]), CODES, `[${name}]`);
  }
  // Без метки LRM обратная кавычка в арабской строке встаёт слева: «`+Alt».
  for (const line of manifest.split('\n').filter((l) => l.startsWith('ar = ') && l.includes('Alt+`'))) assert.ok(line.includes('Alt+`\\u200E'), line);
});

test('Windows: копия от NSIS обновляется на месте, автозапуск остаётся (inst-update)', () => {
  const [uninstall] = section('uninstall');
  assert.equal(value(uninstall, 'key'), conf.productName, 'ключ удаления NSIS из Tauri — имя продукта');
  // [migrate] запустил бы деинсталлятор NSIS, а тот удаляет запись автозапуска и ярлыки.
  assert.equal(section('migrate').length, 0);
  const run = section('uninstall.registry').find((lines) => value(lines, 'key').endsWith('\\CurrentVersion\\Run'));
  assert.equal(value(run, 'name'), conf.productName, 'автозапуск убирает удаление, а не обновление');
  const desktop = section('toggle').find((lines) => value(lines, 'id') === 'desktop');
  assert.equal(value(desktop, 'silent'), 'keep', 'тихое обновление не возвращает удалённый ярлык');
});

test('macOS: фон бренда на всё окно образа (inst-source)', () => {
  const { background, windowSize } = conf.bundle.macOS.dmg;
  const png = readFileSync(join('src-tauri', background));
  assert.deepEqual({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }, windowSize, 'python scripts/dmg-background.py');
});

test('Linux: описание в меню на всех языках, копирайт и лицензия в пакетах (inst-brand)', () => {
  const [tagline] = section('tagline');
  const POSIX = { 'pt-BR': 'pt_BR', 'zh-Hans': 'zh_CN' };
  for (const format of ['deb', 'rpm']) {
    const { desktopTemplate, files } = conf.bundle.linux[format];
    const desktop = read('src-tauri', desktopTemplate);
    for (const code of CODES.filter((c) => c !== 'en')) {
      const comment = value(tagline, code).replace(/[.。।]$/, '');
      assert.ok(desktop.includes(`\nComment[${POSIX[code] ?? code}]=${comment}\n`), `${format}: ${code}`);
    }
    for (const file of ['../NOTICE', '../LICENSE']) assert.ok(Object.values(files).includes(file), `${format}: ${file}`);
  }
  assert.ok(conf.bundle.icon.includes('icons/icon.png'), 'значок 512 px');
});
