import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const manifest = JSON.parse(readFileSync(join(root, 'apps/website/lib/release-manifest.json'), 'utf8'));
const expected = ['scimem-0.3.0.tgz', 'scimem-extension.zip'];
if (manifest.version !== '0.3.0' || manifest.files.length !== 2) throw Error('Unexpected website release manifest');
for (const [i, file] of manifest.files.entries()) {
  if (file.filename !== expected[i]) throw Error('Unexpected download filename: ' + file.filename);
  const path = join(root, 'apps/website/public/downloads', file.filename);
  const bytes = readFileSync(path);
  if (bytes.length !== file.bytes || statSync(path).size !== file.bytes) throw Error('Wrong archive size: ' + file.filename);
  if (createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw Error('Checksum mismatch: ' + file.filename);
}
console.log('Website archives and SHA-256 manifest verified:', expected.join(', '));
