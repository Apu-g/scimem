import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync, gunzipSync } from 'node:zlib';

function zipDirectory(bytes, label) {
  const eocdSignature = 0x06054b50;
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65_557); offset--) {
    if (bytes.readUInt32LE(offset) === eocdSignature) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error(label + ' has no ZIP end record');
  const count = bytes.readUInt16LE(eocd + 10);
  let offset = bytes.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let index = 0; index < count; index++) {
    if (bytes.readUInt32LE(offset) !== 0x02014b50) throw new Error(label + ' has an invalid central directory');
    const method = bytes.readUInt16LE(offset + 10);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const size = bytes.readUInt32LE(offset + 24);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const name = bytes.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    entries.set(name, { name, method, compressedSize, size, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function readZipEntry(bytes, entry) {
  const offset = entry.localOffset;
  if (bytes.readUInt32LE(offset) !== 0x04034b50) throw new Error('Invalid local header for ' + entry.name);
  const nameLength = bytes.readUInt16LE(offset + 26);
  const extraLength = bytes.readUInt16LE(offset + 28);
  const start = offset + 30 + nameLength + extraLength;
  const compressed = bytes.subarray(start, start + entry.compressedSize);
  const result = entry.method === 8 ? inflateRawSync(compressed) : compressed;
  if (result.length !== entry.size) throw new Error('Size mismatch for ' + entry.name);
  return result;
}

function readTarJson(gzipBytes, targetName) {
  const tar = gunzipSync(gzipBytes);
  for (let offset = 0; offset + 512 <= tar.length;) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every(byte => byte === 0)) break;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const path = prefix ? prefix + '/' + name : name;
    const size = Number.parseInt(header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim() || '0', 8);
    const start = offset + 512;
    if (path === targetName) return JSON.parse(tar.subarray(start, start + size).toString('utf8'));
    offset = start + Math.ceil(size / 512) * 512;
  }
  throw new Error('npm tarball is missing ' + targetName);
}


const output=join('apps','local','dist','downloads');
const extensionPath=join(output,'scimem-extension.zip');
const runtimePath=join(output,'scimem-0.3.0.tgz');
if(!existsSync(extensionPath)||!existsSync(runtimePath))throw new Error('Missing extension or npm runtime distribution');
if(existsSync(join(output,'scimem-mcp.zip'))||existsSync(join(output,'scimem-cli.zip')))
  throw new Error('Legacy separate MCP or CLI ZIP must not be shipped');

const manifest=readTarJson(readFileSync(runtimePath),'package/package.json');
const nativePlugin=readTarJson(readFileSync(runtimePath),'package/assets/opencode-native/package.json');
if(nativePlugin.name!=='scimem-opencode-native'||!nativePlugin.exports?.['./tui'])
  throw new Error('Native OpenCode plugin was not bundled into the runtime package');
if(manifest.name!=='scimem'||!manifest.bin?.scimem)
  throw new Error('Installable Scimem runtime CLI is missing');
for(const name of ['@modelcontextprotocol/server','cheerio','defuddle','linkedom','zod']) {
  if(!manifest.dependencies?.[name])throw new Error('Missing npm dependency '+name);
}
const ext=readFileSync(extensionPath);
const entries=zipDirectory(ext,'scimem-extension.zip');
const entry=entries.get('manifest.json');
if(!entry)throw new Error('Extension manifest missing');
const chrome=JSON.parse(readZipEntry(ext,entry).toString('utf8'));
if(chrome.manifest_version!==3||chrome.name!=='SCIMEM Local'||!chrome.host_permissions?.includes('http://127.0.0.1:4318/*'))
  throw new Error('Invalid local Chrome extension');
if(!chrome.optional_host_permissions?.includes('*://*/*'))throw new Error('Optional per-site capture permission missing');
const scripts=[...entries.values()].filter(v=>v.name.endsWith('.js')).map(v=>readZipEntry(ext,v).toString('utf8')).join('\n');
for(const marker of ['Compressed context ready','Full Project README','Download .md']) {
  if(!scripts.includes(marker))throw new Error('Missing browser capture/export UI: '+marker);
}
console.log('Runtime npm package: PASS (scimem@'+manifest.version+')');
console.log('Extension ZIP: PASS ('+entries.size+' entries)');
console.log('Distribution: exactly one npm runtime and one Chrome extension ZIP');
