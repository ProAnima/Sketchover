// Лицензии всего, что входит в программу (ProAnima Brand, `about-third` и `sec-dep-licence`):
// крейты Rust, которые собираются в sketchover для этой машины, и шрифты и иконки бренда.
// Пакетов npm в программе нет: интерфейс без сборщика, а @tauri-apps/cli — инструмент разработки.
// Пишет один текстовый файл, его открывает «О программе»: src/generated/third-party-licences.txt
// (в git не хранится). Запускается сам перед `tauri build` и `tauri dev` (tauri.conf.json).
// Лицензия, которая не подходит открытому продукту под Apache-2.0, останавливает сборку.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const crateDir = join(root, 'src-tauri');
const output = join(root, 'src', 'generated', 'third-party-licences.txt');
const licenceFile = /^(licen[cs]e|copying|notice|copyright|unlicense)([-._ ].*)?$/i;
// Разрешительные лицензии, MPL-2.0 (копилефт на уровне файла, берётся без изменений) и OFL-1.1 (шрифты).
const accepted = new Set(['0BSD', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'BSL-1.0', 'CC0-1.0', 'ISC', 'MIT', 'MIT-0', 'MPL-2.0', 'OFL-1.1', 'Unicode-3.0', 'Unicode-DFS-2016', 'Unlicense', 'Zlib']);

/** Подходит ли выражение SPDX («MIT OR Apache-2.0», «(A OR B) AND C», старое «MIT/Apache-2.0»). */
function licenceAccepted(expression) {
  const tokens = expression.replace(/\//g, ' OR ').match(/\(|\)|[^\s()]+/g) ?? [];
  let at = 0;
  const factor = () => {
    const token = tokens[at++];
    if (token === '(') { const value = any(); return tokens[at++] === ')' && value; }
    if (tokens[at] === 'WITH') at += 2;
    return accepted.has(token ?? '');
  };
  const all = () => { let value = factor(); while (tokens[at] === 'AND') { at += 1; value = factor() && value; } return value; };
  const any = () => { let value = all(); while (tokens[at] === 'OR') { at += 1; value = all() || value; } return value; };
  return any() && at === tokens.length;
}

const normalized = (text) => text.replace(/\r\n?/g, '\n').trim();

function licenceTexts(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && licenceFile.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((entry) => normalized(readFileSync(join(folder, entry.name), 'utf8')));
}

/** Крейты, до которых sketchover доходит обычными зависимостями на платформе этой машины.
 * Без `source` — папка этого репозитория (`client/`, ядро студии): не третья сторона. */
function crates() {
  const target = execFileSync('rustc', ['--print', 'host-tuple'], { encoding: 'utf8' }).trim();
  execFileSync('cargo', ['fetch', '--locked', '--target', target], { cwd: crateDir, stdio: ['ignore', 'ignore', 'inherit'] });
  const meta = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', target], { cwd: crateDir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }));
  const packages = new Map(meta.packages.map((item) => [item.id, item]));
  const nodes = new Map(meta.resolve.nodes.map((node) => [node.id, node]));
  const members = new Set(meta.workspace_members);
  const queue = [...members];
  const seen = new Set(queue);
  while (queue.length > 0) {
    for (const dep of nodes.get(queue.pop())?.deps ?? []) {
      if (!dep.dep_kinds.some((kind) => kind.kind === null) || seen.has(dep.pkg)) continue;
      seen.add(dep.pkg);
      queue.push(dep.pkg);
    }
  }
  return [...seen].filter((id) => !members.has(id)).map((id) => packages.get(id)).filter((item) => item.source !== null).map((item) => ({
    name: item.name,
    version: item.version,
    licence: item.license ?? item.license_file ?? 'unknown',
    source: item.repository ?? '',
    texts: licenceTexts(dirname(item.manifest_path)),
  }));
}

/** Шрифты и иконки — копии из ProAnima Brand в src/brand/ вместе со своими лицензиями. */
function brandWorks() {
  const brand = join(root, 'src', 'brand');
  const text = (file) => [normalized(readFileSync(join(brand, file), 'utf8'))];
  return [
    { name: 'Inter', version: '', licence: 'OFL-1.1', source: 'https://github.com/rsms/inter', texts: text('fonts/OFL-Inter.txt') },
    { name: 'JetBrains Mono', version: '', licence: 'OFL-1.1', source: 'https://github.com/JetBrains/JetBrainsMono', texts: text('fonts/OFL-JetBrainsMono.txt') },
    { name: 'Sora', version: '', licence: 'OFL-1.1', source: 'https://github.com/sora-xor/sora-font', texts: text('fonts/OFL-Sora.txt') },
    { name: 'Lucide icons', version: '1.88.0', licence: 'ISC AND MIT', source: 'https://github.com/lucide-icons/lucide', texts: text('LICENSE-Lucide.txt') },
  ];
}

/** Сначала список, затем каждый текст лицензии один раз, с теми, кто его несёт. */
function render(groups) {
  const texts = new Map();
  const label = (item) => `${item.name}${item.version ? ` ${item.version}` : ''}`;
  const sorted = groups.map((group) => ({ ...group, items: [...group.items].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version)) }));
  for (const item of sorted.flatMap((group) => group.items)) {
    for (const text of item.texts) texts.set(text, [...(texts.get(text) ?? []), label(item)]);
  }
  const numbers = new Map([...texts.keys()].map((text, index) => [text, index + 1]));
  const lines = ['Sketchover: third-party licences', 'Generated at build time from src-tauri/Cargo.lock and src/brand/.', ''];
  for (const group of sorted) {
    lines.push(`== ${group.title} (${group.items.length}) ==`, '');
    for (const item of group.items) {
      const refs = item.texts.map((text) => `[${numbers.get(text)}]`).join(' ') || 'no licence file in the package';
      lines.push(`${label(item)} | ${item.licence} | ${refs}${item.source ? ` | ${item.source}` : ''}`);
    }
    lines.push('');
  }
  lines.push('== Licence texts ==', '');
  for (const [text, users] of texts) lines.push(`--- [${numbers.get(text)}] ${users.join(', ')} ---`, '', text, '');
  return `${lines.join('\n').trimEnd()}\n`;
}

const groups = [
  { title: 'Rust crates', items: crates() },
  { title: 'Fonts and icons', items: brandWorks() },
];
const refused = groups.flatMap((group) => group.items).filter((item) => !licenceAccepted(item.licence));
for (const item of refused) console.error(`Лицензия не подходит: ${item.name} ${item.version} (${item.licence})`);
if (refused.length > 0) process.exit(1);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, render(groups));
console.log(`Лицензии третьих сторон: ${groups.map((group) => `${group.title} ${group.items.length}`).join(', ')}`);
