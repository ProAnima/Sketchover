// Файлы ProAnima Brand, которые нужны интерфейсу: токены, иконки и шрифты.
//
//   node scripts/brand-assets.mjs [путь к proanima-brand]   (по умолчанию ../proanima-brand)
//
// Копирует как есть:
//   src/brand/proanima.css   токены: поверхности, текст, состояния, акцент продукта, длительности
//   src/brand/pa-icons.js    иконки интерфейса — набор бренда (Lucide): icon(), mountIcons()
//   src/brand/LICENSE-Lucide.txt  лицензия Lucide (ISC, иконки из Feather — MIT)
//   src/brand/fonts/         Inter, Sora, JetBrains Mono и их лицензии
//   src/brand/VERSION        версия бренда, с которой снята копия
// Цвет, иконка, шрифт или длительность меняются в бренде, затем этот скрипт забирает их снова;
// руками файлы в src/brand/ не правим. Без зависимостей.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const brand = resolve(process.argv[2] ?? join(root, '..', 'proanima-brand'));
const target = join(root, 'src', 'brand');
mkdirSync(join(target, 'fonts'), { recursive: true });

const { version } = JSON.parse(readFileSync(join(brand, 'tokens', 'tokens.json'), 'utf8')).meta;
const css = readFileSync(join(brand, 'dist', 'css', 'proanima.css'), 'utf8');
const icons = readFileSync(join(brand, 'dist', 'web', 'pa-icons.js'), 'utf8');
// dist/ собирается из токенов; несобранный бренд дал бы копию с чужим номером версии.
for (const [file, text, mark] of [['dist/css/proanima.css', css, `/* ProAnima Brand ${version} `], ['dist/web/pa-icons.js', icons, `// ProAnima Brand ${version} `]]) {
  if (text.startsWith(mark)) continue;
  console.error(`${file} собран не из версии ${version}: сначала node scripts/build.mjs в бренде`);
  process.exit(1);
}
copyFileSync(join(brand, 'dist', 'css', 'proanima.css'), join(target, 'proanima.css'));
copyFileSync(join(brand, 'dist', 'web', 'pa-icons.js'), join(target, 'pa-icons.js'));
writeFileSync(join(target, 'LICENSE-Lucide.txt'), readFileSync(join(brand, 'vendor', 'lucide', 'LICENSE'), 'utf8').replace(/\r\n/g, '\n'));

// файл в бренде, имя здесь, строка об авторских правах для лицензии
const FONTS = [
  ['Inter-opsz-wght.ttf', 'Inter', 'Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)'],
  ['Sora-wght.ttf', 'Sora', 'Copyright 2019 The Sora Project Authors (https://github.com/sora-xor/sora-font)'],
  ['JetBrainsMono-wght.ttf', 'JetBrainsMono', 'Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)'],
];
// Текст SIL Open Font License 1.1: копия из бренда без первой строки (она о другом шрифте).
const ofl = readFileSync(join(brand, 'fonts', 'OFL-CormorantGaramond.txt'), 'utf8').replace(/\r\n/g, '\n');
const licence = ofl.slice(ofl.indexOf('\n') + 1);
for (const [source, name, copyright] of FONTS) {
  copyFileSync(join(brand, 'fonts', source), join(target, 'fonts', `${name}.ttf`));
  writeFileSync(join(target, 'fonts', `OFL-${name}.txt`), `${copyright}\n${licence}`);
}

writeFileSync(join(target, 'VERSION'), `${version}\n`);
console.log(`ProAnima Brand ${version}: токены, иконки и шрифты записаны в src/brand/`);
