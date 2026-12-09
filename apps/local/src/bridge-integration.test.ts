import {describe,it,expect} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LocalStore} from './store.js';
import {PairingManager} from './pairing.js';
import {createLocalServer} from './server.js';

describe('extension to local bridge integration and failure modes',()=>{
  it('pairs, refuses unauthorized calls, deduplicates captures, and keeps projects isolated',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-bridge-edge-'));
    const store=new LocalStore(join(home,'test.sqlite'));
    const pairings=new PairingManager(home);
    const server=createLocalServer(store,'test-local-owner-token',{pairings,providersHome:home});
    await new Promise<void>(done=>server.listen(0,'127.0.0.1',done));
    const address=server.address();if(!address||typeof address==='string')throw Error('Missing port');
    const base='http://127.0.0.1:'+address.port;
    const origin='chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const owner={Authorization:'Bearer test-local-owner-token'};
    const ext=(token?:string)=>({Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})});
    const request=(path:string,options:RequestInit={})=>fetch(base+'/api/v1/'+path,options);
    try{
      expect((await request('projects')).status).toBe(401);
      expect((await request('projects',{headers:{Origin:'https://evil.example',...owner}})).status).toBe(403);
      expect((await request('projects',{headers:ext()})).status).toBe(403);
      const badPair=await request('pair/start',{method:'POST',headers:ext(),body:'{}'});
      expect(badPair.status).toBe(403);
      const started=await request('pair/start',{method:'POST',headers:{...owner,'Content-Type':'application/json'},body:'{}'});
      expect(started.status).toBe(200);
      const {code}=await started.json() as {code:string};
      expect(code).toHaveLength(8);
      const badClaim=await request('pair/claim',{method:'POST',headers:ext(),body:JSON.stringify({code:'ABCDEFGH'})});
      expect(badClaim.status).toBe(400);
      const claim=await request('pair/claim',{method:'POST',headers:ext(),body:JSON.stringify({code})});
      expect(claim.status).toBe(200);
      const {token,paired}=await claim.json() as {token:string;paired:boolean};
      expect(paired).toBe(true);expect(token).toMatch(/^[a-f0-9]{64}$/);
      expect((await request('pair/claim',{method:'POST',headers:ext(),body:JSON.stringify({code})})).status).toBe(400);
      expect((await request('projects',{headers:ext('bad-token')})).status).toBe(401);
      expect((await request('projects',{headers:ext(token)})).status).toBe(200);
      expect((await request('providers',{headers:ext(token)})).status).toBe(403);
      expect((await request('providers',{method:'POST',headers:ext(token),body:JSON.stringify({provider:'groq',key:'test-credential'} )})).status).toBe(403);
      const input={project:'CameraQA',title:'CSI camera command',url:'https://example.org/camera',
        content:'Connect the CSI ribbon to Raspberry Pi 3. Use rpicam-hello to test camera detection. The first test should not require a cloud account.',
        platform:'browser-extension'};
      const first=await request('capture',{method:'POST',headers:ext(token),body:JSON.stringify(input)});
      expect(first.status).toBe(200);
      const stored=await first.json() as {sourceId:string;project:string;deduped:boolean;indexedChunks:number;semanticIndex:{total:number;embedded:number;requested:boolean}};
      expect(stored.indexedChunks).toBeGreaterThan(0);
      expect(stored.semanticIndex.total).toBe(stored.indexedChunks);
      expect(stored.semanticIndex.embedded).toBe(0);
      expect(stored.project).toBe('CameraQA');expect(stored.deduped).toBe(false);
      const second=await request('capture',{method:'POST',headers:ext(token),body:JSON.stringify(input)});
      expect(second.status).toBe(200);
      const duplicate=await second.json() as {sourceId:string;deduped:boolean};
      expect(duplicate.deduped).toBe(true);expect(duplicate.sourceId).toBe(stored.sourceId);
      const list=await request('projects',{headers:ext(token)});
      const {projects}=await list.json() as {projects:Array<{name:string;sourceCount:number}>};
      expect(projects.find(p=>p.name==='CameraQA')?.sourceCount).toBe(1);
      const locate=await request('source/locate?id='+encodeURIComponent(stored.sourceId),{headers:ext(token)});
      expect((await locate.json() as {source:{project:string}}).source.project).toBe('CameraQA');
      const read=await request('source?project=CameraQA&id='+stored.sourceId,{headers:ext(token)});
      expect(read.status).toBe(200);
      expect((await read.json() as {source:{content:string}}).source.content).toContain('rpicam-hello');
      expect((await request('source?project=Other&id='+stored.sourceId,{headers:ext(token)})).status).toBe(404);
      expect((await request('capture',{method:'POST',headers:ext(token),body:JSON.stringify({...input,url:'javascript:alert(1)'})})).status).toBe(400);
      expect((await request('capture',{method:'POST',headers:ext(token),body:JSON.stringify({...input,content:''})})).status).toBe(400);
      const ask=await request('ask',{method:'POST',headers:ext(token),
        body:JSON.stringify({project:'CameraQA',question:'What camera command was saved?',responseMode:'evidence',budget:500})});
      expect(ask.status).toBe(200);
      const result=await ask.json() as {pack:{sources:unknown[]};handoffMarkdown:string;answer:null};
      expect(result.pack.sources.length).toBeGreaterThan(0);
      expect(result.handoffMarkdown).toContain(stored.sourceId);
      expect(result.answer).toBeNull();
    }finally{
      await new Promise<void>(done=>server.close(()=>done()));
      store.close();rmSync(home,{recursive:true,force:true});
    }
  });
});
