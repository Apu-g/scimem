import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { LocalStore } from './store.js';
import {randomUUID} from 'node:crypto';
import { createLocalServer } from './server.js';
import { PairingManager } from './pairing.js';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { makeScimemMcp } from './mcp.js';

const EXT = 'chrome-extension://' + 'b'.repeat(32);
const ROOT_TOKEN = 'unit-test-local-owner-token';

describe('SCIMEM two-surface installer and browser capture API', () => {
  it('serves only the runtime and extension packages after owner authorization', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'scimem-download-test-'));
    const folder = join(dir, 'downloads');
    mkdirSync(folder);
    const tgz=Buffer.from([0x1f,0x8b,0x08,0x00]);
    writeFileSync(join(folder,'scimem-0.3.0.tgz'),tgz);
    const store = new LocalStore(':memory:');
    const server = createLocalServer(store, ROOT_TOKEN, { downloadsDir: folder, pairings: new PairingManager(dir) });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('No local address');
    const base = 'http://127.0.0.1:' + address.port;
    try {
      expect((await fetch(base + '/api/v1/packages')).status).toBe(401);
      const headers = { Authorization: 'Bearer ' + ROOT_TOKEN };
      const list = await (await fetch(base + '/api/v1/packages', { headers })).json() as { packages: { id: string; ready: boolean }[] };
      expect(list.packages.map(item => item.id).sort()).toEqual(['extension', 'npm']);
      expect(list.packages.find(item => item.id === 'extension')?.ready).toBe(false);
      expect((await fetch(base + '/api/v1/packages/extension', { headers })).status).toBe(503);
      const npmDownloaded=await fetch(base+'/api/v1/packages/npm',{headers});
      expect(npmDownloaded.status).toBe(200);
      expect(npmDownloaded.headers.get('content-type')).toContain('application/gzip');
      expect(Buffer.from(await npmDownloaded.arrayBuffer())).toEqual(tgz);
      expect((await fetch(base + '/api/v1/packages/mcp', { headers })).status).toBe(404);
      expect((await fetch(base + '/api/v1/packages/cli', { headers })).status).toBe(404);
      expect((await fetch(base + '/api/v1/packages/../secret', { headers })).status).toBe(404);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns a repairable 401 for stale paired tokens, then accepts a fresh pairing without losing sources',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-expired-capture-'));
    const store=new LocalStore(join(home,'memory.sqlite'));
    const saved=store.capture({project:'arkeye',title:'Saved before pairing reset',content:'Captured research already in memory.'});
    const server=createLocalServer(store,ROOT_TOKEN,{pairings:new PairingManager(home)});
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const address=server.address();
    if(!address||typeof address==='string')throw Error('No port');
    const base='http://127.0.0.1:'+address.port;
    const owner={Authorization:'Bearer '+ROOT_TOKEN,'Content-Type':'application/json'};
    const ext={Origin:EXT,'Content-Type':'application/json'};
    try{
      const initial=await (await fetch(base+'/api/v1/pair/start',{method:'POST',headers:owner})).json() as {code:string};
      const first=await (await fetch(base+'/api/v1/pair/claim',{method:'POST',headers:ext,body:JSON.stringify({code:initial.code})})).json() as {token:string};
      const next=await (await fetch(base+'/api/v1/pair/start',{method:'POST',headers:owner})).json() as {code:string};
      const second=await (await fetch(base+'/api/v1/pair/claim',{method:'POST',headers:ext,body:JSON.stringify({code:next.code})})).json() as {token:string};
      const expired=await fetch(base+'/api/v1/capture',{
        method:'POST',headers:{...ext,Authorization:'Bearer '+first.token},
        body:JSON.stringify({project:'arkeye',title:'Should not import',content:'This should fail auth'}),
      });
      expect(expired.status).toBe(401);
      expect(await expired.json()).toMatchObject({code:'extension_pairing_required'});
      const valid=await fetch(base+'/api/v1/capture',{
        method:'POST',headers:{...ext,Authorization:'Bearer '+second.token},
        body:JSON.stringify({project:'arkeye',title:'Capture after re-pair',content:'Successful capture after a fresh paired token, with searchable content.'}),
      });
      expect(valid.status).toBe(200);
      expect(store.readSource('arkeye',saved.id)?.content).toContain('already in memory');
      expect(store.search('arkeye','Successful capture').length).toBeGreaterThan(0);
    }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));store.close();rmSync(home,{recursive:true,force:true});}
  });

  it('accepts authorized capture from two Chrome profiles sharing one extension ID',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-profiles-'));
    const store=new LocalStore(join(home,'memory.sqlite'));
    const server=createLocalServer(store,ROOT_TOKEN,{pairings:new PairingManager(home)});
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const address=server.address();
    if(!address||typeof address==='string')throw new Error('No port');
    const base='http://127.0.0.1:'+address.port;
    const owner={Authorization:'Bearer '+ROOT_TOKEN,'Content-Type':'application/json'};
    const ext={Origin:EXT,'Content-Type':'application/json'};
    const ids=[randomUUID(),randomUUID()];
    try{
      const tokens:string[]=[];
      for(const id of ids){
        const created=await (await fetch(base+'/api/v1/pair/start',{method:'POST',headers:owner})).json() as {code:string};
        const claim=await fetch(base+'/api/v1/pair/claim',{method:'POST',headers:{...ext,'X-SCIMEM-Installation-ID':id},
          body:JSON.stringify({code:created.code,installationId:id})});
        expect(claim.status).toBe(200);
        tokens.push((await claim.json() as {token:string}).token);
      }
      for(let i=0;i<ids.length;i++){
        const response=await fetch(base+'/api/v1/capture',{method:'POST',
          headers:{...ext,'X-SCIMEM-Installation-ID':ids[i]!,Authorization:'Bearer '+tokens[i]!},
          body:JSON.stringify({project:'arkeye',title:'Browser profile '+i,content:'Distinct profile capture content '+i+' is searchable.'})});
        expect(response.status).toBe(200);
      }
      expect(store.search('arkeye','Distinct profile capture').length).toBeGreaterThan(0);
      const mismatched=await fetch(base+'/api/v1/projects',{headers:{...ext,'X-SCIMEM-Installation-ID':ids[1]!,Authorization:'Bearer '+tokens[0]!}});
      expect(mismatched.status).toBe(401);
    }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));store.close();rmSync(home,{recursive:true,force:true});}
  });
  it('searches the shared project through the authenticated extension API with tolerant names and citations',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-search-api-'));
    const store=new LocalStore(join(home,'memory.sqlite'));
    const wikipedia=store.capture({project:'opencv',title:'Rajinikanth',
      url:'https://en.wikipedia.org/wiki/Rajinikanth',
      content:'Rajinikanth was born as Shivaji Rao Gaikwad. He is an Indian actor and film producer.'});
    store.capture({project:'arkeye',title:'Arkeye application',content:'The app has a live monitor and inventory.'});
    const server=createLocalServer(store,ROOT_TOKEN,{pairings:new PairingManager(home)});
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const address=server.address();
    if(!address||typeof address==='string')throw Error('No address');
    const base='http://127.0.0.1:'+address.port;
    try{
      const url=base+'/api/v1/search?project=opencv&q='+encodeURIComponent('who is rajnikanth based on our project')+'&limit=8';
      const unauthorized=await fetch(url);
      expect(unauthorized.status).toBe(401);
      const res=await fetch(url,{headers:{Authorization:'Bearer '+ROOT_TOKEN}});
      expect(res.status).toBe(200);
      const data=await res.json() as {hits:Array<{sourceId:string;url:string;title:string;text:string}>};
      expect(data.hits[0]).toMatchObject({
        sourceId:wikipedia.id,title:'Rajinikanth',url:'https://en.wikipedia.org/wiki/Rajinikanth',
      });
      expect(data.hits[0]?.text).toContain('Shivaji Rao Gaikwad');
      const wrong=await fetch(base+'/api/v1/search?project=arkeye&q=rajnikanth',{headers:{Authorization:'Bearer '+ROOT_TOKEN}});
      expect((await wrong.json() as {hits:unknown[]}).hits).toEqual([]);
    }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));store.close();rmSync(home,{recursive:true,force:true});}
  });
  it('pairs one browser extension and scrapes Wikipedia HTML into the same searchable local database', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'scimem-pair-api-'));
    const database = join(dir, 'memory.sqlite');
    const store = new LocalStore(database);
    const server = createLocalServer(store, ROOT_TOKEN, { pairings: new PairingManager(dir), downloadsDir: dir });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('No local address');
    const base = 'http://127.0.0.1:' + address.port;
    const owner = { Authorization: 'Bearer ' + ROOT_TOKEN, 'Content-Type': 'application/json' };
    const extensionHeaders = { Origin: EXT, 'Content-Type': 'application/json' };
    try {
      const pairingRes = await fetch(base + '/api/v1/pair/start', { method: 'POST', headers: owner });
      expect(pairingRes.status).toBe(200);
      const pairing = await pairingRes.json() as { code: string };
      const preflight = await fetch(base + '/api/v1/pair/claim', {
        method: 'OPTIONS',
        headers: {
          Origin: EXT, 'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'authorization,content-type,x-scimem-extension-id',
        },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('access-control-allow-origin')).toBe(EXT);
      expect(preflight.headers.get('access-control-allow-headers')).toContain('X-SCIMEM-Extension-ID');
      const claimed = await fetch(base + '/api/v1/pair/claim', {
        method: 'POST', headers: extensionHeaders, body: JSON.stringify({ code: pairing.code }),
      });
      expect(claimed.status).toBe(200);
      const { token } = await claimed.json() as { token: string };
      const allowed = {
        ...extensionHeaders, Authorization: 'Bearer ' + token,
        'X-SCIMEM-Extension-ID': EXT.slice('chrome-extension://'.length),
      };
      expect((await fetch(base + '/api/v1/projects', { headers: allowed })).status).toBe(200);
      const withoutOrigin = await fetch(base + '/api/v1/projects', {
        headers: { Authorization: 'Bearer ' + token, 'X-SCIMEM-Extension-ID': EXT.slice('chrome-extension://'.length) },
      });
      expect(withoutOrigin.status).toBe(200);
      expect((await fetch(base + '/api/v1/projects', { headers: { ...allowed, Origin: 'https://evil.example' } })).status).toBe(403);

      const saved = await fetch(base + '/api/v1/capture', {
        method: 'POST', headers: allowed, body: JSON.stringify({
          project: 'Local', title: 'OpenCV article',
          html: `<html lang="en"><head>
            <meta property="og:description" content="Open source computer vision">
            <meta property="og:site_name" content="Wikipedia">
            <meta name="author" content="Wikipedia contributors">
            <link rel="canonical" href="https://en.wikipedia.org/wiki/OpenCV">
          </head><body><nav>Navigation menu</nav><main id="mw-content-text">
            <div class="mw-parser-output"><h1>OpenCV</h1>
              <p>OpenCV is an open-source computer vision library. This is a Wikipedia research capture with enough detail to index.</p>
              <h2>History</h2><p>It provides common infrastructure for computer vision applications.</p>
              <sup class="reference">[1]</sup>
            </div></main><footer>Cookie policy</footer><script>window.secret='NEVER_INDEX';</script></body></html>`,
          url: 'https://en.wikipedia.org/wiki/OpenCV', platform: 'browser-extension',
          metadata: { canonicalUrl: 'https://en.wikipedia.org/wiki/OpenCV', language: 'en' },
        }),
      });
      expect(saved.status).toBe(200);
      const savedData = await saved.json() as {
        textChars: number; wordCount: number; platform: string;
        metadata: { siteName?: string; author?: string; canonicalUrl?: string };
      };
      expect(savedData.textChars).toBeGreaterThan(80);
      expect(savedData.wordCount).toBeGreaterThan(10);
      expect(savedData.platform).toBe('wikipedia');
      expect(savedData.metadata.siteName).toBe('Wikipedia');
      expect(savedData.metadata.author).toBe('Wikipedia contributors');
      expect(store.search('Local', 'computer vision OpenCV').length).toBe(1);

      const trace = await fetch(base + '/api/v1/trace?project=Local', { headers: allowed });
      expect(trace.status).toBe(200);
      const traceData = await trace.json() as { sources: { id:string; title: string; url: string | null; preview: string; metadata: { author?: string } }[] };
      expect(traceData.sources[0]?.title).toBe('OpenCV article');
      expect(traceData.sources[0]?.url).toBe('https://en.wikipedia.org/wiki/OpenCV');
      expect(traceData.sources[0]?.preview).toContain('OpenCV is an open-source computer vision library');
      expect(traceData.sources[0]?.preview).not.toContain('Navigation menu');
      expect(traceData.sources[0]?.preview).not.toContain('NEVER_INDEX');
      expect(traceData.sources[0]?.metadata.author).toBe('Wikipedia contributors');

      // The MCP process opens the same LocalStore, not a second memory database.
      // Open a second SQLite connection, as a separate MCP process would.
      const mcpStore = new LocalStore(database);
      const mcpServer = makeScimemMcp(mcpStore, { workspaceRoot: dir });
      const mcpClient = new Client({ name: 'scimem-extension-e2e', version: '0.3.0' });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      await Promise.all([mcpServer.connect(serverTransport), mcpClient.connect(clientTransport)]);
      try {
        const evidence = await mcpClient.callTool({
          name: 'scimem_search', arguments: { project: 'Local', question: 'OpenCV computer vision' },
        });
        expect(evidence.isError).not.toBe(true);
        expect(JSON.stringify(evidence.content)).toContain('https://en.wikipedia.org/wiki/OpenCV');
        const context = await mcpClient.callTool({
          name: 'scimem_get_context', arguments: { project: 'Local', question: 'What does OpenCV provide?' },
        });
        expect(context.isError).not.toBe(true);
        expect(JSON.stringify(context.content)).toContain('[1]');
        expect(JSON.stringify(context.content)).toContain('OpenCV is an open-source computer vision library');
      } finally {
        await mcpClient.close();
        await mcpServer.close();
        mcpStore.close();
      }
      expect((await fetch(base + '/api/v1/pair/claim', {
        method: 'POST', headers: extensionHeaders, body: JSON.stringify({ code: pairing.code }),
      })).status).not.toBe(200);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
