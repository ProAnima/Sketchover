// Whether this copy of the packaging core is the brand's, byte for byte (line endings aside).
//   node <the copy's folder>/check.mjs
// A copy is never edited in a product: a change is made in the brand's packaging/ and copied again.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STAMP = 'BRAND.json';
// GitHub runs a workflow only from .github/workflows of the repository: this one is copied there too.
export const WORKFLOW = 'macos/proanima-apple-sign.yml';
const SKIP = new Set([STAMP, 'test', '.gitignore']);

const digest = (file) => createHash('sha256').update(readFileSync(file, 'utf8').replaceAll('\r\n', '\n')).digest('hex');

/** Every file of the core: its path with `/` and the hash of its text. */
export function hashes(root, at = '') {
  const found = {};
  for (const entry of readdirSync(join(root, at), { withFileTypes: true })) {
    if ((at === '' && SKIP.has(entry.name)) || entry.name === '__pycache__') continue;
    const path = at ? `${at}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(found, hashes(root, path));
    else found[path] = digest(join(root, path));
  }
  return found;
}

/** The workflow's place in the repository the copy is in, or null outside one. */
export function workflowIn(root) {
  for (let at = root; ; at = dirname(at)) {
    if (existsSync(join(at, '.git'))) return join(at, '.github', 'workflows', WORKFLOW.split('/').pop());
    if (dirname(at) === at) return null;
  }
}

/** What differs from the stamp; an empty list when nothing does. */
export function differences(root) {
  if (!existsSync(join(root, STAMP))) return [`${STAMP} is missing`];
  const { files } = JSON.parse(readFileSync(join(root, STAMP), 'utf8'));
  const here = hashes(root);
  const changed = [...new Set([...Object.keys(files), ...Object.keys(here)])].filter((path) => files[path] !== here[path]).sort();
  const workflow = workflowIn(root);
  if (workflow && existsSync(workflow) && digest(workflow) !== files[WORKFLOW]) changed.push(`.github/workflows/${WORKFLOW.split('/').pop()}`);
  return changed;
}

// Node gives this file's real path and the one that was typed: through a link they differ, and the
// check would pass without running.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const root = dirname(fileURLToPath(import.meta.url));
  const changed = differences(root);
  if (changed.length) {
    console.error(`The packaging core differs from ProAnima Brand's:\n  ${changed.join('\n  ')}\nChange it in the brand (packaging/) and copy it again: node scripts/packaging-copy.mjs <folder>`);
    process.exit(1);
  }
  console.log(`Packaging core of ProAnima Brand ${JSON.parse(readFileSync(join(root, STAMP), 'utf8')).brand}: unchanged`);
}
