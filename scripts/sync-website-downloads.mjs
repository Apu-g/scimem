import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const from = join(root, 'apps/local/dist/downloads');
const to = join(root, 'apps/website/public/downloads');
mkdirSync(to, { recursive: true });
const names = ['scimem-0.3.0.tgz', 'scimem-extension.zip'];
const releases = [];
for (const name of names) {
  const bytes = readFileSync(join(from, name));
  if (bytes.length < 1024) throw Error('Release archive is unexpectedly small: ' + name);
  if (name.endsWith('.tgz') && (bytes[0] !== 0x1f || bytes[1] !== 0x8b)) throw Error('Invalid gzip archive: ' + name);
  if (name.endsWith('.zip') && (bytes[0] !== 0x50 || bytes[1] !== 0x4b)) throw Error('Invalid ZIP archive: ' + name);
  copyFileSync(join(from, name), join(to, name));
  releases.push({
    filename: name,
    bytes: statSync(join(to, name)).size,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}
const manifest = { version: '0.3.0', generatedAt: new Date().toISOString(), files: releases };
writeFileSync(join(root, 'apps/website/lib/release-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('Website release assets synced:', releases.map(({ filename, bytes }) => filename + ' (' + bytes + ' bytes)').join(', '));
