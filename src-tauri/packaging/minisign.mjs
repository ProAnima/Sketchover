// The update signature: minisign's format as Tauri's updater, pas-Hub's latest.json and `minisign -V`
// read it. Ed25519, BLAKE2b and scrypt are Node's own; here is only the layout of the files.
//
//   node minisign.mjs <packaging.json> <file>...   write <file>.sig for the updater
//
// Reads keys made by `tauri signer generate` and minisign keys of the usual kind ("Ed"). Rules: upd-signature, sec-upd-*.
import { createHash, createPrivateKey, createPublicKey, scryptSync, sign, verify as verifyBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { readProduct, start } from './lib.mjs';

const UNTRUSTED = 'untrusted comment: ', TRUSTED = 'trusted comment: ';

/** Standard base64 in its one spelling: Node's decoder alone would skip what does not belong. */
function base64(line) {
  const bytes = Buffer.from(line, 'base64');
  if (bytes.toString('base64') !== line) throw new Error('not base64');
  return bytes;
}

/** The lines of a minisign file; Tauri keeps the whole file in base64 once more. */
function lines(source) {
  const plain = source.trim().startsWith(UNTRUSTED) ? source : base64(source.trim()).toString('utf8');
  const found = plain.replaceAll('\r\n', '\n').trimEnd().split('\n');
  if (!found[0].startsWith(UNTRUSTED)) throw new Error('not a minisign file');
  return found;
}

/** The parameters libsodium takes for these limits (crypto_pwhash_scryptsalsa208sha256). */
function scryptParameters(opslimit, memlimit) {
  const ops = Math.max(opslimit, 32768), r = 8, small = ops < memlimit / 32;
  const most = Math.floor(small ? ops / (r * 4) : memlimit / (r * 128));
  let log = 1;
  while (log < 63 && 2 ** log <= most / 2) log++;
  return { N: 2 ** log, r, p: small ? 1 : Math.floor(Math.min(Math.floor(ops / 4 / 2 ** log), 0x3fffffff) / r) };
}

/** A public key: its id and its key object. */
export function publicKey(source) {
  const single = source.trim().includes('\n') || source.trim().startsWith(UNTRUSTED) || source.trim().length > 60;
  const raw = base64(single ? lines(source)[1] : source.trim());
  if (raw.length !== 42 || raw.toString('latin1', 0, 2) !== 'Ed') throw new Error('not a minisign public key');
  return {
    id: raw.subarray(2, 10).toString('hex'),
    key: createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw.subarray(10)]), format: 'der', type: 'spki' }),
  };
}

/** A secret key, opened with its password. */
export function secretKey(source, password = '') {
  const raw = base64(lines(source)[1]);
  if (raw.length !== 158 || raw.toString('latin1', 0, 2) !== 'Ed' || raw.toString('latin1', 4, 6) !== 'B2') throw new Error('not a minisign secret key');
  const box = Buffer.from(raw.subarray(54)), kdf = raw.toString('latin1', 2, 4);
  if (kdf === 'Sc') {
    const { N, r, p } = scryptParameters(Number(raw.readBigUInt64LE(38)), Number(raw.readBigUInt64LE(46)));
    const stream = scryptSync(password, raw.subarray(6, 38), box.length, { N, r, p, maxmem: 256 * N * r + 1024 * 1024 });
    for (let i = 0; i < box.length; i++) box[i] ^= stream[i];
  } else if (kdf !== '\0\0') throw new Error('the secret key is locked in a way this reader does not know');
  const key = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), box.subarray(8, 40)]), format: 'der', type: 'pkcs8' });
  const own = createPublicKey(key).export({ format: 'der', type: 'spki' }).subarray(12);
  if (!own.equals(box.subarray(40, 72))) throw new Error('the password of the update key is wrong');
  return { id: box.subarray(0, 8).toString('hex'), key };
}

/** Signs bytes as `minisign -S` does (BLAKE2b-512 first). `comment` is signed too. */
export function signature(bytes, secret, comment) {
  if (/[\r\n]/.test(comment)) throw new Error('the trusted comment is one line');
  const body = sign(null, createHash('blake2b512').update(bytes).digest(), secret.key);
  const whole = sign(null, Buffer.concat([body, Buffer.from(comment)]), secret.key);
  return [`${UNTRUSTED}signature from ProAnima packaging`, Buffer.concat([Buffer.from('ED'), Buffer.from(secret.id, 'hex'), body]).toString('base64'), TRUSTED + comment, whole.toString('base64'), ''].join('\n');
}

/** Checks a signature, in either spelling, against a public key; returns the trusted comment. */
export function verify(bytes, source, trusted) {
  const [, body, comment, whole] = lines(source), raw = base64(body);
  if (raw.length !== 74 || raw.toString('latin1', 0, 2) !== 'ED' || !comment?.startsWith(TRUSTED)) throw new Error('not a minisign signature');
  const id = raw.subarray(2, 10).toString('hex'), signed = raw.subarray(10), said = comment.slice(TRUSTED.length);
  if (id !== trusted.id) throw new Error(`signed with the key ${id}, but installed copies trust ${trusted.id}`);
  if (!verifyBytes(null, createHash('blake2b512').update(bytes).digest(), trusted.key, signed)
    || !verifyBytes(null, Buffer.concat([signed, Buffer.from(said)]), trusted.key, base64(whole))) throw new Error('the signature does not match the file');
  return said;
}

/**
 * Signs a file for the updater and writes `<file>.sig` as Tauri does: minisign's text in base64,
 * with the version inside, so another version's file cannot be passed off as this one.
 * The secret key is TAURI_SIGNING_PRIVATE_KEY (its text or a path) with
 * TAURI_SIGNING_PRIVATE_KEY_PASSWORD, else the files of `update_key` in packaging.json. The result
 * is checked against the public key in the product: with another key no installed copy would take it.
 */
export async function signForUpdate(file, version, keys) {
  if (!keys?.public) throw new Error('update_key.public is missing: installed copies would refuse the update');
  const given = process.env.TAURI_SIGNING_PRIVATE_KEY || keys.secret;
  const source = given && existsSync(given) ? readFileSync(given, 'utf8') : process.env.TAURI_SIGNING_PRIVATE_KEY;
  if (!source) throw new Error(`no update key: set TAURI_SIGNING_PRIVATE_KEY or put it in ${keys.secret}`);
  const password = process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? (keys.password && existsSync(keys.password) ? readFileSync(keys.password, 'utf8').replace(/\r?\n$/, '') : '');
  const bytes = readFileSync(file);
  await rm(`${file}.sig`, { force: true });
  const made = signature(bytes, secretKey(source, password), `timestamp:${Math.floor(Date.now() / 1000)}\tfile:${basename(file)}\tversion:${version}`);
  const trusted = publicKey(keys.public);
  verify(bytes, made, trusted);
  const sig = Buffer.from(made).toString('base64');
  await writeFile(`${file}.sig`, sig);
  console.log(`${basename(file)}.sig: signed with the key ${trusted.id}, which the product trusts`);
  return sig;
}

await start(import.meta.url, async ([config, ...files]) => {
  if (!files.length) throw new Error('usage: node minisign.mjs <packaging.json> <file>...');
  const product = readProduct(config);
  for (const file of files) await signForUpdate(resolve(file), product.version, product.update_key);
});
