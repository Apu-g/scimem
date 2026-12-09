import { describe, expect, it } from 'vitest';
import { LocalStore } from './store.js';
import { createLocalServer } from './server.js';

describe('project source library',()=>{
 it('lists projects with capture counts and recent activity, including empty projects',()=>{
  const store=new LocalStore(':memory:');
  try{
   store.ensureProject('Empty');
   store.capture({project:'Nilo',title:'OCR research',content:'OCR pipeline captures scratch-pad symbols',platform:'browser-extension'});
   store.capture({project:'Nilo',title:'MCP session',content:'Keep the voice agent independent',platform:'mcp'});
   const overview=store.projectOverview();
   const nilo=overview.find(p=>p.name==='Nilo');
   expect(nilo?.sourceCount).toBe(2);
   expect(nilo?.platforms).toContain('mcp');
   expect(nilo?.lastCapturedAt).toMatch(/T/);
   expect(overview.find(p=>p.name==='Empty')?.sourceCount).toBe(0);
  }finally{store.close();}
 });
 it('serves a scoped full-source preview, not a source belonging to another project',async()=>{
  const store=new LocalStore(':memory:');
  const saved=store.capture({project:'Nilo',title:'Camera wiring',content:'Connect the CSI ribbon carefully to Raspberry Pi 3',url:'https://example.org/rpi'});
  const server=createLocalServer(store,'library-test-token');
  await new Promise<void>(ok=>server.listen(0,'127.0.0.1',ok));
  const addr=server.address();if(!addr||typeof addr==='string')throw Error('No port');
  const base='http://127.0.0.1:'+addr.port;
  const headers={Authorization:'Bearer library-test-token'};
  try{
   const projects=await(await fetch(base+'/api/v1/projects',{headers})).json() as {projects:Array<{name:string;sourceCount:number}>};
   expect(projects.projects.find(p=>p.name==='Nilo')?.sourceCount).toBe(1);
   const response=await fetch(base+'/api/v1/source?project=Nilo&id='+saved.id,{headers});
   expect(response.status).toBe(200);
   const record=await response.json() as {source:{content:string;title:string;id:string}};
   expect(record.source.content).toContain('CSI ribbon');
   expect(record.source.title).toBe('Camera wiring');
   const denied=await fetch(base+'/api/v1/source?project=Scimem&id='+saved.id,{headers});
   expect(denied.status).toBe(404);
  }finally{
   await new Promise<void>(ok=>server.close(()=>ok()));store.close();
  }
 });
});