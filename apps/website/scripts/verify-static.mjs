import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(site, 'out');
const manifest = JSON.parse(readFileSync(join(site, 'lib/release-manifest.json'), 'utf8'));

function isFile(path) {
  try { return statSync(path).isFile(); }
  catch { return false; }
}

for (const { filename, sha256 } of manifest.files) {
  for (const folder of ['public/downloads', 'out/downloads']) {
    const file = join(site, folder, filename);
    if (!isFile(file)) throw Error(`Missing release archive: ${file}`);
    const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
    if (actual !== sha256) throw Error(`Archive checksum mismatch: ${file}`);
  }
}

const pages = [];
function visit(dir) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) visit(file);
    else if (name.endsWith('.html')) pages.push(file);
  }
}
visit(out);
if (pages.length < 17) throw Error(`Expected 17+ HTML pages; got ${pages.length}`);

let links = 0;
for (const page of pages) {
  const html = readFileSync(page, 'utf8');
  for (const [, raw] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (!raw.startsWith('/')) continue;
    const path = decodeURIComponent(raw.split(/[?#]/)[0]);
    const target = join(out, path);
    if (![target, join(target, 'index.html'), target + '.html'].some(isFile)) {
      throw Error(`Broken link ${raw} in ${page}`);
    }
    links++;
  }
}
for (const required of ['index.html', 'download/index.html', 'docs/index.html']) {
  if (!isFile(join(out, required))) throw Error(`Missing required page: ${required}`);
}
console.log(`SCIMEM prebuilt website verified: ${pages.length} pages, ${links} links, ${manifest.files.length} SHA-256 checked archives. No npm install required.`);
