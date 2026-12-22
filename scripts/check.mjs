// Проверки интерфейса без сборщика и зависимостей (npm run check):
// синтаксис каждого модуля, что каждый импорт ссылается на существующий экспорт,
// что все словари локализации содержат одни и те же ключи, по словарю на каждый язык набора бренда
// и ни одной общей строки бренда (они берутся из src/brand/l10n как есть),
// что общие ядра src-tauri/client и src-tauri/packaging не правили,
// что файлы установщиков macOS и Linux соответствуют манифесту.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const SRC = 'src';
const errors = [];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (name.endsWith('.js')) out.push(path);
  }
  return out;
}
const files = walk(SRC);

// 1. Синтаксис: node --check понимает ES-модули только с расширением .mjs.
const tmp = mkdtempSync(join(tmpdir(), 'sketchover-check-'));
try {
  files.forEach((file, i) => {
    const copy = join(tmp, `${i}.mjs`);
    copyFileSync(file, copy);
    try {
      execFileSync(process.execPath, ['--check', copy], { stdio: 'pipe' });
    } catch (e) {
      errors.push(`${file}: ${String(e.stderr).split('\n').slice(0, 4).join(' ')}`);
    }
  });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

// 2. Импорты: файл существует, имя экспортируется, импортированное используется.
function exportsOf(file) {
  const text = readFileSync(file, 'utf8');
  const names = new Set();
  for (const m of text.matchAll(/export\s+(?:async\s+)?(?:const|let|function|class)\s+(\w+)/g)) names.add(m[1]);
  for (const m of text.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) names.add(part.trim().split(/\s+as\s+/).pop());
  }
  if (/export default/.test(text)) names.add('default');
  return names;
}
let imports = 0;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/import\s+(?:(\w+)|\{([^}]+)\})\s+from\s+'([^']+)'/g)) {
    const target = join(dirname(file), m[3]);
    if (!existsSync(target)) {
      errors.push(`${file}: нет файла ${m[3]}`);
      continue;
    }
    const available = exportsOf(target);
    const names = m[1] ? [['default', m[1]]] : m[2].split(',').map((p) => p.trim()).filter(Boolean)
      .map((p) => { const [from, as] = p.split(/\s+as\s+/); return [from, as ?? from]; });
    for (const [name, local] of names) {
      imports++;
      if (!available.has(name)) errors.push(`${file}: ${m[3]} не экспортирует ${name}`);
      const uses = text.match(new RegExp(`\\b${local}\\b`, 'g'))?.length ?? 0;
      if (uses < 2) errors.push(`${file}: ${local} импортирован, но не используется`);
    }
  }
}

// 3. Локализация: у всех словарей те же ключи, что у русского.
const keysOf = (lang) => new Set([...readFileSync(join(SRC, 'i18n', `${lang}.js`), 'utf8').matchAll(/^ {2}'([\w.]+)':/gm)].map((m) => m[1]));
const reference = keysOf('ru');
const { LANGUAGES } = await import(pathToFileURL(join(SRC, 'brand', 'pa-lang.js')).href);
const dicts = readdirSync(join(SRC, 'i18n')).map((name) => name.replace(/\.js$/, '')).filter((lang) => lang !== 'index');
const absent = LANGUAGES.filter((lang) => !dicts.includes(lang));
const foreign = dicts.filter((lang) => !LANGUAGES.includes(lang));
if (absent.length) errors.push(`i18n: нет словарей ${absent.join(', ')}`);
if (foreign.length) errors.push(`i18n: словари вне набора бренда ${foreign.join(', ')}`);
for (const lang of LANGUAGES) {
  if (!existsSync(join(SRC, 'brand', 'l10n', `${lang}.js`))) errors.push(`brand/l10n: нет общих строк ${lang} — node scripts/brand-assets.mjs`);
}
const common = new Set(Object.keys((await import(pathToFileURL(join(SRC, 'brand', 'l10n', 'en.js')).href)).default));
const redefined = [...reference].filter((k) => common.has(k));
if (redefined.length) errors.push(`i18n: общие строки бренда переписаны в словарях продукта: ${redefined.join(', ')}`);
for (const lang of dicts) {
  if (lang === 'ru') continue;
  const keys = keysOf(lang);
  const missing = [...reference].filter((k) => !keys.has(k));
  const extra = [...keys].filter((k) => !reference.has(k));
  if (missing.length) errors.push(`i18n/${lang}: нет ключей ${missing.join(', ')}`);
  if (extra.length) errors.push(`i18n/${lang}: лишние ключи ${extra.join(', ')}`);
}

// 4. Общие ядра студии — копии из ProAnima Brand без правок.
for (const core of ['client', 'packaging']) {
  const { differences } = await import(pathToFileURL(join('src-tauri', core, 'check.mjs')).href);
  const edited = differences(join('src-tauri', core));
  if (edited.length) errors.push(`src-tauri/${core}: отличается от ProAnima Brand: ${edited.join(', ')}`);
}

// 5. Запись меню, метаданные AppStream, Info.plist, фон образа и значки — из packaging.json и setup.toml.
const { staleFiles } = await import(pathToFileURL(join('src-tauri', 'packaging', 'files.mjs')).href);
const { readProduct } = await import(pathToFileURL(join('src-tauri', 'packaging', 'lib.mjs')).href);
const stale = staleFiles(readProduct(join('src-tauri', 'installer', 'packaging.json')));
if (stale.length) errors.push(`устарели, нужен npm run installer:files: ${stale.join(', ')}`);

console.log(`Модулей: ${files.length}, импортов: ${imports}, ключей локализации: ${reference.size}`);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('Всё в порядке');
