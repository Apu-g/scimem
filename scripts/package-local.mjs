import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildZip } from '../apps/web/lib/zip.ts';

const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dist = join(repo, 'apps/local/dist');
const output = join(dist, 'downloads');
const extensionOutput = join(repo, 'apps/extension/.output/chrome-mv3');
const version = '0.3.0';

function requireBuild() {
  for (const name of ['mcp.js', 'store.js', 'server.js', 'scraper.js', 'workspace.js', 'compiler.js', 'pairing.js']) {
    if (!existsSync(join(dist, name))) throw new Error('Local dist missing ' + name + '. Run pnpm --filter @scimem/local build first.');
  }
}

function listFiles(root, subpath = '') {
  const result = [];
  for (const entry of readdirSync(join(root, subpath), { withFileTypes: true })) {
    const current = join(subpath, entry.name);
    if (entry.isDirectory()) result.push(...listFiles(root, current));
    if (entry.isFile()) result.push({ path: current.replaceAll('\\', '/'), data: readFileSync(join(root, current)) });
  }
  return result;
}

function writePackage(name, entries) {
  const path = join(output, 'scimem-' + name + '.zip');
  writeFileSync(path, buildZip(entries));
  const bytes = statSync(path).size;
  if (bytes < 120) throw Error('Invalid empty distribution ' + name);
  console.log('Created ' + path + ' (' + Math.ceil(bytes / 1024) + ' KiB)');
}

function createNpmTarball(entries, directory) {
  const staging = mkdtempSync(join(tmpdir(), 'scimem-npm-pack-'));
  try {
    for (const entry of entries) {
      if (!entry.name.startsWith(directory)) throw Error('Invalid package entry');
      const relative = entry.name.slice(directory.length);
      const target = join(staging, relative);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, entry.data);
    }
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const result = spawnSync(npm, ['pack', '--json', '--ignore-scripts'], {
      cwd: staging, encoding: 'utf8', shell: process.platform === 'win32', env: { ...process.env, npm_config_audit: 'false' },
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error('npm pack failed: ' + result.stderr);
    const listed = JSON.parse(result.stdout);
    const packed = Array.isArray(listed) ? listed[0] : Object.values(listed)[0];
    const filename = packed?.filename;
    if (typeof filename !== 'string' || !filename.endsWith('.tgz')) throw Error('Invalid npm pack output: ' + result.stdout.slice(0, 200));
    return { name: directory + filename, data: readFileSync(join(staging, filename)) };
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

function publicNpmEntries() {
  const directory='scimem-release/';
  const files=listFiles(dist).filter(file=>file.path.endsWith('.js')||
    file.path==='dashboard.html'||file.path==='downloads/scimem-extension.zip');
  const dependencies={
    '@modelcontextprotocol/client':'2.4.0',
    '@modelcontextprotocol/server':'2.4.0',
    cheerio:'^1.2.0',defuddle:'^0.19.6',linkedom:'^0.18.15',zod:'^4.6.5',
  };
  const manifest={
    name:'scimem',version,private:false,type:'module',
    description:'Local-first developer memory: browser capture, SQLite search, CLI and MCP for OpenCode, Codex and Claude Code',
    engines:{node:'>=26.0.0'},
    bin:{scimem:'./bin/scimem.mjs','scimem-mcp':'./bin/scimem-mcp.mjs'},
    dependencies,
    keywords:['mcp','memory','cli','ai','codex','opencode','chrome-extension'],
    files:['bin/','dist/','assets/','README.md','docs/'],
  };
  const entries=files.map(file=>({name:directory+'dist/'+file.path,data:file.data}));
  entries.push(
    {name:directory+'package.json',data:Buffer.from(JSON.stringify(manifest,null,2)+'\n')},
    {name:directory+'bin/scimem.mjs',data:Buffer.from('#!/usr/bin/env node\nimport { runCLI } from "../dist/cli.js";\nawait runCLI(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});\n')},
    {name:directory+'bin/scimem-mcp.mjs',data:Buffer.from('#!/usr/bin/env node\nimport { startMcp } from "../dist/mcp.js";\nawait startMcp(process.argv[2]==="--client"?process.argv[3]:process.argv[2]).catch(error=>{console.error(error.message);process.exitCode=1;});\n')},
    ...['package.json','index.mjs','tui.mjs'].map(filename=>({
      name:directory+'assets/opencode-native/'+filename,
      data:readFileSync(join(repo,'apps','local','assets','opencode-native',filename)),
    })),
    ...listFiles(extensionOutput).map(file=>({
      name:directory+'assets/chrome-extension/'+file.path,
      data:file.data,
    })),
    {name:directory+'assets/agent-memory-skill/SKILL.md',
      data:readFileSync(join(repo,'apps','local','assets','agent-memory-skill','SKILL.md'))},
    {name:directory+'README.md',data:readFileSync(join(repo,'docs','NPM_AND_CLIENT_SETUP.md'))},
    {name:directory+'docs/TOOLS.md',data:readFileSync(join(repo,'docs','MCP_TOOLS.md'))},
  );
  return entries;
}

function buildExtension() {
  const extensionDir = join(repo, 'apps/extension');
  const wxtDir = join(extensionDir, 'node_modules/wxt');
  const wxtManifest = JSON.parse(readFileSync(join(wxtDir, 'package.json'), 'utf8'));
  const cliPath = join(wxtDir, wxtManifest.bin.wxt);
  const result = spawnSync(process.execPath, [cliPath, 'build'], {
    cwd: extensionDir, stdio: 'inherit',
    env: { ...process.env, SCIMEM_EXTENSION_MODE: 'local', VITE_SCIMEM_LOCAL_MODE: '1' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error('Local extension WXT build failed with code ' + result.status);
  const manifest = JSON.parse(readFileSync(join(extensionOutput, 'manifest.json'), 'utf8'));
  if (manifest.name !== 'SCIMEM Local' || !manifest.host_permissions.includes('http://127.0.0.1:4318/*')) {
    throw Error('Extension built with unexpected cloud configuration; refusing to publish ZIP');
  }
  if (!manifest.optional_host_permissions?.includes('*://*/*')) {
    throw Error('Extension is missing per-site optional host permissions; refusing to publish ZIP');
  }
  if (JSON.stringify(manifest).includes('supabase.co')) throw Error('Local extension unexpectedly requests cloud permissions');
  const files = listFiles(extensionOutput).map(file => ({ name: file.path, data: file.data }));
  if (!files.some(file => file.name === 'manifest.json')) throw Error('Extension manifest missing');
  writePackage('extension', files);
}

export function packageLocal() {
  requireBuild();
  mkdirSync(output, { recursive: true, mode: 0o755 });
  // Do not leave a stale legacy CLI archive beside the two supported clients.
  rmSync(join(output, 'scimem-cli.zip'), { force: true });
  buildExtension();
  const npmPackage=createNpmTarball(publicNpmEntries(),'scimem-release/');
  writeFileSync(join(output,'scimem-'+version+'.tgz'),npmPackage.data);
  console.log('Created npm CLI package '+join(output,'scimem-'+version+'.tgz')+' ('+Math.ceil(npmPackage.data.length/1024)+' KiB)');
  // The npm runtime already bundles MCP; do not ship a redundant MCP-only ZIP.
  rmSync(join(output,'scimem-mcp.zip'),{force:true});
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    packageLocal();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
