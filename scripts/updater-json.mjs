// latest.json для обновлений: записи macOS и Linux пишет tauri-action, запись Windows — этот
// скрипт (установщик для Windows собирается из ProAnima Setup, scripts/windows-setup.mjs).
//
//   node scripts/updater-json.mjs <latest.json> <Sketchover-Setup-X.Y.Z.exe> <его .sig>
//
// Файл latest.json меняется на месте. Его читают и Hub (отдаёт как есть, со своими ссылками),
// и запасной адрес на GitHub.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * latest.json с установщиком как единственной записью Windows. Обновлятор Tauri ищет сначала
 * `windows-x86_64-<тип сборки>`, потом `windows-x86_64`: копии 0.6.0 и раньше (тип nsis) и копии
 * нового установщика (тип неизвестен) приходят к одной записи. Ссылка — рядом с остальными.
 */
export function withWindows(latest, { name, signature }) {
  if (!latest?.platforms || typeof latest.platforms !== 'object') throw new Error('в latest.json нет platforms');
  if (!signature?.trim()) throw new Error(`${name}.sig пустой`);
  const other = Object.values(latest.platforms).find((entry) => entry?.url)?.url;
  const base = other ? new URL('.', other).href : 'https://github.com/ProAnima/Sketchover/releases/latest/download/';
  const platforms = Object.fromEntries(Object.entries(latest.platforms).filter(([key]) => !key.startsWith('windows-')));
  platforms['windows-x86_64'] = { signature: signature.trim(), url: new URL(encodeURIComponent(name), base).href };
  return { ...latest, platforms };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [file, setup, sig] = process.argv.slice(2);
  if (!file || !setup || !sig) {
    console.error('usage: node scripts/updater-json.mjs <latest.json> <setup.exe> <setup.exe.sig>');
    process.exit(1);
  }
  const next = withWindows(JSON.parse(readFileSync(file, 'utf8')), { name: basename(setup), signature: readFileSync(sig, 'utf8') });
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`latest.json: ${Object.keys(next.platforms).join(', ')}`);
}
