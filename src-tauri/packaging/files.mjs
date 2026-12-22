#!/usr/bin/env node
// Writes the files a product keeps in git for its Linux packages and its macOS app: the menu entry,
// the AppStream metainfo, the icons, Info.plist and the background of the disk image.
//
//   node files.mjs <packaging.json> [--brand <checkout>]   write them
//   node files.mjs <packaging.json> --check                fail when a text file is stale; needs no
//                                                          brand, so a product's CI can run it
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND, brandCheckout, brandFile, copyright, pinned, readArgs, readPin, readProduct, readTexts, run, start, text } from './lib.mjs';

const xml = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
/** The language's name in the system: pt_BR, zh_CN; the same as the brand's for the rest. */
const locale = (code) => BRAND.linux.locales[code] ?? code;
const others = BRAND.languages.filter((code) => code !== 'en');

/**
 * The menu entry. No placeholder is left in it, so Tauri's `desktopTemplate` takes the same file
 * as every other packager.
 */
export function desktopEntry(product, texts) {
  const { linux, brand } = product;
  const value = (s) => s.replaceAll('\\', '\\\\');
  const lines = [
    'Type=Application',
    `Name=${brand.name}`,
    `Comment=${value(texts.tagline.en)}`,
    ...others.map((code) => `Comment[${locale(code)}]=${value(texts.tagline[code])}`),
    `Exec=${linux.command}${linux.mime?.length ? ' %U' : ''}`,
    `Icon=${linux.icon}`,
    'Terminal=false',
    `Categories=${linux.categories.join(';')};`,
    ...(linux.keywords?.length ? [`Keywords=${linux.keywords.join(';')};`] : []),
    ...(linux.mime?.length ? [`MimeType=${linux.mime.join(';')};`] : []),
    `StartupWMClass=${linux.command}`,
  ];
  return `[Desktop Entry]\n${lines.join('\n')}\n`;
}

/** The AppStream metainfo: what GNOME Software, KDE Discover and the AppImage catalogue show. */
export function metainfo(product, texts) {
  const { linux, brand, repository, licence } = product;
  const said = (tag, table, pad) => [`${pad}<${tag}>${xml(table.en)}</${tag}>`, ...others.map((code) => `${pad}<${tag} xml:lang="${locale(code)}">${xml(table[code])}</${tag}>`)];
  const sentence = Object.fromEntries(BRAND.languages.map((code) => [code, texts.tagline[code] + ({ ja: '。', 'zh-Hans': '。', hi: '।' }[code] ?? '.')]));
  return `${[
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<component type="desktop-application">',
    `  <id>${brand.app_id}</id>`,
    `  <name>${xml(brand.name)}</name>`,
    ...said('summary', texts.tagline, '  '),
    `  <developer id="${BRAND.publisher_id}">`,
    `    <name>${xml(BRAND.publisher)}</name>`,
    '  </developer>',
    '  <metadata_license>CC0-1.0</metadata_license>',
    `  <project_license>${xml(licence.id)}</project_license>`,
    '  <description>',
    ...said('p', sentence, '    '),
    ...(texts.points.length ? ['    <ul>', ...texts.points.flatMap((point) => said('li', point, '      ')), '    </ul>'] : []),
    '  </description>',
    `  <launchable type="desktop-id">${xml(linux.desktop_id)}</launchable>`,
    `  <url type="homepage">${xml(product.homepage ?? repository)}</url>`,
    `  <url type="bugtracker">${xml(repository)}/issues</url>`,
    '  <categories>',
    ...linux.categories.map((name) => `    <category>${xml(name)}</category>`),
    '  </categories>',
    '  <provides>',
    `    <binary>${xml(linux.command)}</binary>`,
    '  </provides>',
    '  <content_rating type="oars-1.1"/>',
    '</component>',
  ].join('\n')}\n`;
}

const plist = (value, pad) => {
  if (value === true || value === false) return `${pad}<${value}/>`;
  if (typeof value === 'number') return `${pad}<${Number.isInteger(value) ? 'integer' : 'real'}>${value}</${Number.isInteger(value) ? 'integer' : 'real'}>`;
  if (Array.isArray(value)) return `${pad}<array>\n${value.map((v) => plist(v, `${pad}  `)).join('\n')}\n${pad}</array>`;
  if (typeof value === 'object') return `${pad}<dict>\n${Object.entries(value).map(([k, v]) => `${pad}  <key>${xml(k)}</key>\n${plist(v, `${pad}  `)}`).join('\n')}\n${pad}</dict>`;
  return `${pad}<string>${xml(value)}</string>`;
};

/**
 * The fields every app has, then the product's own. Tauri writes the identifier, the versions, the
 * icon and the executable itself and merges this file over them; an app put together by hand
 * (`executable` in packaging.json) gets those here too.
 */
export function infoPlist(product) {
  const { macos, brand, version } = product;
  const common = {
    CFBundleDevelopmentRegion: BRAND.default_language,
    CFBundleLocalizations: BRAND.languages,
    CFBundleName: brand.name,
    CFBundleDisplayName: brand.name,
    NSHumanReadableCopyright: copyright(product.year),
    LSApplicationCategoryType: macos.category,
    NSHighResolutionCapable: true,
  };
  const whole = macos.executable && {
    CFBundleIdentifier: brand.app_id,
    CFBundleExecutable: macos.executable,
    CFBundleIconFile: `${brand.icon}.icns`,
    CFBundlePackageType: 'APPL',
    CFBundleInfoDictionaryVersion: '6.0',
    CFBundleShortVersionString: version.replace(/-.*/, ''),
    CFBundleVersion: version.replace(/-.*/, ''),
    LSMinimumSystemVersion: macos.minimum,
  };
  const all = { ...common, ...whole, ...macos.plist };
  const missing = Object.keys(all).filter((key) => all[key] === undefined);
  if (missing.length) throw new Error(`macos: ${missing.join(', ')} has no value (category, minimum)`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- Written by packaging/files.mjs from packaging.json. Do not edit. -->
<plist version="1.0">
${plist(all, '')}
</plist>
`;
}

/** The text files: path and what it must hold. */
export function textFiles(product) {
  const texts = product.linux ? readTexts(product.setup, product.points) : null;
  const { linux, macos } = product;
  return [
    linux?.files.desktop && [linux.files.desktop, desktopEntry(product, texts)],
    linux?.files.metainfo && [linux.files.metainfo, metainfo(product, texts)],
    macos?.files.info && [macos.files.info, infoPlist(product)],
  ].filter(Boolean);
}

/** The pictures: where the icons and the disk image's background lie. */
const pictures = ({ linux, macos }) => [
  ...(linux?.files.icons ? BRAND.linux.icons.map((n) => [join(linux.files.icons, `${n}x${n}.png`), [n, n]]) : []),
  ...(macos?.files.background ? [[macos.files.background, BRAND.dmg.window], [macos.files.background.replace(/\.png$/, '@2x.png'), BRAND.dmg.window.map((n) => n * 2)]] : []),
];

/** What is missing or stale among the files in git. */
export function staleFiles(product) {
  const stale = textFiles(product).filter(([path, wanted]) => !existsSync(path) || text(path) !== wanted).map(([path]) => path);
  for (const [path, [width, height]] of pictures(product)) {
    const png = existsSync(path) && readFileSync(path);
    if (!png || png.toString('latin1', 1, 4) !== 'PNG' || png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) stale.push(path);
  }
  return stale;
}

const save = async (path, data) => { await mkdir(dirname(path), { recursive: true }); await writeFile(path, data); };

export async function writeFiles(product, given) {
  for (const [path, wanted] of textFiles(product)) await save(path, wanted);
  if (!pictures(product).length) return;
  const brand = brandCheckout(product.root, given), commit = pinned(brand, readPin(product.pin)), { icon } = product.brand;
  if (product.linux?.files.icons) {
    for (const n of BRAND.linux.icons) await save(join(product.linux.files.icons, `${n}x${n}.png`), brandFile(brand, commit, `icons/platform/${icon}/png/${icon}-${n}.png`));
  }
  if (product.macos?.files.background) {
    const work = await mkdtemp(join(tmpdir(), 'proanima-dmg-'));
    try {
      const font = join(work, 'Inter.ttf'), facts = join(work, 'facts.json');
      await writeFile(font, brandFile(brand, commit, 'fonts/Inter-opsz-wght.ttf'));
      await writeFile(facts, JSON.stringify({ name: product.brand.name, endorsement: BRAND.endorsement, copyright: copyright(product.year), dmg: BRAND.dmg, colors: product.brand.colors, family: product.brand.family }));
      await mkdir(dirname(product.macos.files.background), { recursive: true });
      // Needs Pillow in the interpreter's own packages: -I leaves the person's folders out.
      run(process.env.PYTHON ?? 'python', ['-I', join(dirname(fileURLToPath(import.meta.url)), 'macos', 'dmg_background.py'), facts, font, product.macos.files.background]);
    } finally { await rm(work, { recursive: true, force: true }); }
  }
}

await start(import.meta.url, async (argv) => {
  const args = readArgs(argv, { flags: ['check'], options: ['brand'], usage: 'usage: node files.mjs <packaging.json> [--check] [--brand <checkout>]' });
  const product = readProduct(args._[0]), short = (path) => relative(product.root, path).replaceAll('\\', '/');
  if (!args.check) await writeFiles(product, args.brand);
  const stale = staleFiles(product);
  if (stale.length) throw new Error(`stale or missing, write them again with node files.mjs ${args._[0]}:\n  ${stale.map(short).join('\n  ')}`);
  console.log(`${product.brand.name}: ${[...textFiles(product), ...pictures(product)].length} files ${args.check ? 'are current' : 'written'}`);
});
