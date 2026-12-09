import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const out = join(root, 'apps/website/out');
const pages = [];
function collect(dir) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) collect(file);
    else if (name.endsWith('.html')) pages.push(file);
  }
}
collect(out);
if (pages.length < 17) throw Error('Static export is missing pages: ' + pages.length);
let checked = 0;
for (const page of pages) {
  const html = readFileSync(page, 'utf8');
  for (const [, raw] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (!raw.startsWith('/')) continue;
    const pathname = decodeURIComponent(raw.split(/[?#]/)[0]);
    const target = join(out, pathname);
    const options = pathname.endsWith('/')
      ? [join(target, 'index.html')]
      : [target, join(target, 'index.html'), target + '.html'];
    if (!options.some(file => { try { return statSync(file).isFile(); } catch { return false; } })) {
      throw Error('Broken internal link ' + raw + ' on ' + page.replace(out, ''));
    }
    checked++;
  }
}
const home = readFileSync(join(out, 'index.html'), 'utf8');
if (!home.includes('Your project') || !home.includes('OpenCode') || !home.includes('Download SCIMEM')) throw Error('Landing page content missing');
const download = readFileSync(join(out, 'download/index.html'), 'utf8');
for (const name of ['scimem-0.3.0.tgz', 'scimem-extension.zip']) {
  if (!download.includes(name)) throw Error('Download link missing ' + name);
}
console.log('Static site verified:', pages.length, 'HTML pages,', checked, 'internal asset/route links');
