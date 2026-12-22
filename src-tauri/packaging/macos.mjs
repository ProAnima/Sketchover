#!/usr/bin/env node
// The macOS disk image: signs a built .app with Developer ID, has Apple notarize it and packs it
// into <Name>-<version>.dmg with the brand's window (macos/sign.sh). Rules: inst-mac, inst-mac-sign.
//
//   node macos.mjs <packaging.json> --app <Name.app> --out <folder> [--unsigned] [--sign]
//
// On a Mac only, with python3 that has macos/requirements.txt. The workflow
// macos/proanima-apple-sign.yml runs it with the account in the environment: APPLE_TEAM_ID,
// KEYCHAIN, ASC_KEY_FILE, ASC_KEY_ID, ASC_ISSUER_ID.
// --unsigned makes the image without an account, to look at it; macOS blocks such an app.
// --sign writes <file>.app.tar.gz.sig for the updater (minisign.mjs).
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND, fileName, readArgs, readProduct, run, start } from './lib.mjs';
import { signForUpdate } from './minisign.mjs';

/** The window of the disk image in the form dmgbuild reads. */
export const dmgSettings = (product, app) => {
  const [width, height] = BRAND.dmg.window, place = ([x, y]) => ({ x, y });
  return {
    title: product.brand.name,
    background: product.macos.files.background,
    'icon-size': 128,
    'text-size': 12,
    window: { position: { x: 200, y: 120 }, size: { width, height } },
    format: 'UDZO',
    contents: [
      { ...place(BRAND.dmg.app), type: 'file', path: app, name: basename(app) },
      { ...place(BRAND.dmg.applications), type: 'link', path: '/Applications', name: 'Applications' },
    ],
  };
};

export async function macosImage(product, { app, out, unsigned = false }) {
  if (process.platform !== 'darwin') throw new Error('the disk image is built on macOS');
  const { macos, brand, version } = product;
  if (!macos?.files.background) throw new Error('packaging.json has no macos.files.background');
  if (!existsSync(join(app, 'Contents', 'Info.plist'))) throw new Error(`${app} is not an app`);
  if (basename(app) !== `${brand.name}.app`) throw new Error(`the app is named ${basename(app)}, not ${brand.name}.app`);
  const account = ['APPLE_TEAM_ID', 'KEYCHAIN', 'ASC_KEY_FILE', 'ASC_KEY_ID', 'ASC_ISSUER_ID'];
  const absent = unsigned ? [] : account.filter((name) => !process.env[name]);
  if (absent.length) throw new Error(`no ${absent.join(', ')}: signing needs the Apple account (--unsigned for a trial)`);
  const work = await mkdtemp(join(tmpdir(), 'proanima-dmg-'));
  try {
    const settings = join(work, 'dmg.json');
    await writeFile(settings, JSON.stringify(dmgSettings(product, app)));
    run('bash', [join(dirname(fileURLToPath(import.meta.url)), 'macos', 'sign.sh')], {
      env: {
        ...process.env, APP: app, OUT: out, VOLUME: brand.name, FILE: fileName(brand.name), VERSION: version.replace(/-.*/, ''),
        APP_ID: brand.app_id, LANGUAGES: String(BRAND.languages.length), DMG_SETTINGS: settings,
        UNSIGNED: unsigned ? '1' : '', RESIGN: macos.resign === false ? '0' : '1', ENTITLEMENTS: macos.entitlements ?? '', TEAM: process.env.APPLE_TEAM_ID ?? '',
      },
    });
  } finally { await rm(work, { recursive: true, force: true }); }
  return ['dmg', 'app.tar.gz'].map((end) => join(out, `${fileName(brand.name)}-${version.replace(/-.*/, '')}.${end}`));
}

await start(import.meta.url, async (argv) => {
  const usage = 'usage: node macos.mjs <packaging.json> --app <Name.app> --out <folder> [--unsigned] [--sign]';
  const args = readArgs(argv, { flags: ['unsigned', 'sign'], options: ['app', 'out'], usage });
  if (!args.app || !args.out) throw new Error(usage);
  const product = readProduct(args._[0]);
  const [dmg, archive] = await macosImage(product, { app: resolve(args.app), out: resolve(args.out), unsigned: args.unsigned });
  if (args.sign) await signForUpdate(archive, product.version, product.update_key);
  console.log(`${dmg}\n${archive}`);
});
