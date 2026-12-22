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
const packaging = JSON.parse(read('src-tauri', 'installer', 'packaging.json'));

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
  assert.match(JSON.parse(read('src-tauri', 'installer', 'proanima-setup.json')).commit, /^[0-9a-f]{40}$/, 'целый коммит бренда, не ветка');
  assert.equal(conf.bundle.copyright, `© ${packaging.year} ProAnima Studio`, 'год в packaging.json и в «О программе»');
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
  assert.deepEqual({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }, windowSize, 'npm run installer:files');
});

test('Linux: общие запись меню, метаданные, значки и лицензия в каждом пакете (inst-linux-files)', () => {
  // Что в самих файлах, сверяет npm run check, что в готовых пакетах — packaging/linux/check.sh.
  const { files, desktop_id, icon } = packaging.linux;
  const inConfig = (path) => join('installer', path).replaceAll('\\', '/');
  assert.equal(desktop_id, `${conf.productName}.desktop`, 'так называет запись меню сам Tauri');
  assert.equal(icon, value(section('')[0], 'main_exe').replace('.exe', ''), 'так называет значки сам Tauri');
  for (const format of ['deb', 'rpm', 'appimage']) {
    const { desktopTemplate, files: added } = conf.bundle.linux[format];
    if (format !== 'appimage') assert.equal(desktopTemplate, inConfig(files.desktop));
    assert.equal(added[`/usr/share/metainfo/${conf.identifier}.metainfo.xml`], inConfig(files.metainfo), format);
  }
  assert.equal(conf.bundle.linux.deb.files['/usr/share/doc/sketchover/copyright'], '../NOTICE');
  for (const file of ['LICENSE', 'NOTICE']) assert.equal(conf.bundle.linux.rpm.files[`/usr/share/licenses/sketchover/${file}`], `../${file}`);
  for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) assert.ok(conf.bundle.icon.includes(`icons/${size}x${size}.png`), `значок ${size} px`);
  assert.equal(conf.bundle.icon[0], 'icons/32x32.png', 'первый PNG — значок окна');
});
