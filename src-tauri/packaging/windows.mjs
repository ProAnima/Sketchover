#!/usr/bin/env node
// The Windows installer: ProAnima Setup (the brand's setup/) at the pinned commit, with the
// product's manifest built in and its files packed into it. One <Name>-Setup-<version>.exe.
// Rules: inst-source, inst-file, inst-sign.
//
//   node windows.mjs <packaging.json> [--brand <checkout>] [--sign] [--setup-source <setup folder> --out <folder>]
//
// Run it after the product's own build. --sign writes <file>.sig for the updater (minisign.mjs).
// --setup-source builds another setup folder as it is, to try a change of ProAnima Setup before it
// is in the brand; it needs --out, so the result never lands among the releases.
import { existsSync, statSync } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { brandCheckout, brandFolder, fileName, output, pinned, readArgs, readPin, readProduct, run, start } from './lib.mjs';
import { signForUpdate } from './minisign.mjs';

/** Asked for no rights: a program for every user would ask for them even to pack or to say its version. */
const asInvoker = { ...process.env, __COMPAT_LAYER: 'RunAsInvoker' };

/**
 * Authenticode, once the studio has a certificate: PROANIMA_SIGN_COMMAND is a JSON list, the program
 * and its arguments with "{file}" where the file goes. No shell is involved. Without it nothing is
 * signed, and Windows SmartScreen warns.
 */
function codesign(file) {
  const command = process.env.PROANIMA_SIGN_COMMAND && JSON.parse(process.env.PROANIMA_SIGN_COMMAND);
  if (!command) return false;
  if (!Array.isArray(command) || !command.includes('{file}')) throw new Error('PROANIMA_SIGN_COMMAND is a JSON list with "{file}" in it');
  run(command[0], command.slice(1).map((part) => (part === '{file}' ? file : part)));
  const status = output('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(Get-AuthenticodeSignature -LiteralPath $env:PROANIMA_SIGNED).Status'], { env: { ...process.env, PROANIMA_SIGNED: file } });
  if (status !== 'Valid') throw new Error(`${file}: Windows does not accept its signature (${status})`);
  return true;
}

/**
 * Builds the installer and returns its path.
 *   pin       { commit, brand } of proanima-brand; setupSource takes a folder instead of it
 *   manifest  the product's setup.toml
 *   version, year
 *   files     { name in the install folder: source file }, or `stage`, a folder that is ready
 *   work      a folder of build output git ignores: the sources, cargo's target, the staged files
 *   out       where the installer goes: a folder, or the whole name when it ends with .exe
 */
export async function windowsSetup({ root, brand, pin, setupSource, manifest, version, year, files, stage, work, out }) {
  if (process.platform !== 'win32') throw new Error('the Windows installer is built on Windows');
  if (!existsSync(manifest)) throw new Error(`${manifest} is missing`);
  // Asked before the long build.
  const absent = Object.values(files ?? {}).filter((from) => !existsSync(from));
  if (absent.length) throw new Error(`build the product first, these files are missing:\n  ${absent.join('\n  ')}`);

  let source = setupSource;
  if (!source) {
    const checkout = brandCheckout(root, brand);
    source = await brandFolder(checkout, pinned(checkout, pin), 'setup', work);
  }
  console.log(`ProAnima Setup: ${setupSource ?? `brand ${pin.brand} (${pin.commit.slice(0, 8)})`}`);
  const target = join(work, 'target');
  run(process.env.CARGO ?? 'cargo', ['build', '--release', '--locked', '--manifest-path', join(source, 'Cargo.toml'), '--target-dir', target], {
    env: { ...process.env, PROANIMA_SETUP_MANIFEST: manifest, PROANIMA_SETUP_VERSION: version, PROANIMA_SETUP_YEAR: String(year) },
  });
  const program = join(target, 'release', 'proanima-setup.exe');
  // "Signal Lab 1.4.0": the name is the brand's, with `part` of the manifest when it has one.
  const said = output(program, ['--version'], { env: asInvoker });
  if (!said.endsWith(` ${version}`)) throw new Error(`the setup program says "${said}", not ${version}`);

  if (files) {
    stage = join(work, 'stage');
    await rm(stage, { recursive: true, force: true });
    for (const [name, from] of Object.entries(files)) {
      const to = join(stage, name);
      await mkdir(dirname(to), { recursive: true });
      await copyFile(from, to);
      if (extname(name).toLowerCase() === '.exe') codesign(to);
    }
  }
  const file = extname(out) === '.exe' ? out : join(out, `${fileName(said.slice(0, -version.length - 1))}-Setup-${version}.exe`);
  await mkdir(dirname(file), { recursive: true });
  for (const old of [file, `${file}.sig`]) await rm(old, { force: true });
  run(program, ['--pack', file, stage], { env: asInvoker });
  if (output(file, ['--version'], { env: asInvoker }) !== said) throw new Error(`${file} does not start`);
  // Before the update signature: Authenticode changes the file.
  const signed = codesign(file);
  console.log(`${file} (${(statSync(file).size / 1048576).toFixed(1)} MB${signed ? '' : ', no Authenticode signature'})`);
  return file;
}

await start(import.meta.url, async (argv) => {
  const usage = 'usage: node windows.mjs <packaging.json> [--brand <checkout>] [--sign] [--setup-source <setup folder> --out <folder>]';
  const args = readArgs(argv, { flags: ['sign'], options: ['brand', 'setup-source', 'out'], usage });
  if (args['setup-source'] && (!args.out || args.sign)) throw new Error('--setup-source is for trying a change: it needs --out and is never signed');
  const product = readProduct(args._[0]);
  if (!product.windows) throw new Error(`${args._[0]} has no "windows"`);
  const file = await windowsSetup({
    ...product.windows, root: product.root, brand: args.brand, pin: readPin(product.pin), manifest: product.setup,
    version: product.version, year: product.year,
    ...(args['setup-source'] && { setupSource: resolve(args['setup-source']) }), ...(args.out && { out: resolve(args.out) }),
  });
  if (args.sign) await signForUpdate(file, product.version, product.update_key);
});
