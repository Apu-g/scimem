import {it,expect,vi,afterEach} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {LocalStore} from './store.js';
import {indexNvidia} from './workflow.js';
import {nvidiaModel} from './ai.js';

const previous={home:process.env.SCIMEM_HOME,key:process.env.NVIDIA_API_KEY};
afterEach(()=>{
 vi.unstubAllGlobals();
 if(previous.home===undefined)delete process.env.SCIMEM_HOME;else process.env.SCIMEM_HOME=previous.home;
 if(previous.key===undefined)delete process.env.NVIDIA_API_KEY;else process.env.NVIDIA_API_KEY=previous.key;
});
it('embeds all captured chunks and does not re-charge for exact duplicate capture',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'scimem-index-'));
 process.env.SCIMEM_HOME=dir;
 process.env.NVIDIA_API_KEY='fake-nvidia-key-for-local-test';
 const calls:string[][]=[];
 vi.stubGlobal('fetch',vi.fn(async(_url:string,options:RequestInit)=>{
   const body=JSON.parse(String(options.body)) as {input:string[]};
   calls.push(body.input);
   return {ok:true,json:async()=>({data:body.input.map((_,index)=>({index,embedding:[1,0,0]}))})};
 }));
 const store=new LocalStore(':memory:');
 try {
  const text='A camera explanation with detailed steps. '.repeat(75);
  const saved=store.capture({project:'QA',title:'Full camera',content:text});
  const chunks=store.chunksForSource(saved.id).length;
  expect(chunks).toBeGreaterThan(1);
  expect(await indexNvidia(store,saved.id)).toBe(chunks);
  expect(store.embeddingCoverage(saved.id,nvidiaModel())).toEqual({total:chunks,embedded:chunks});
  const duplicate=store.capture({project:'QA',title:'Full camera',content:text});
  expect(duplicate.deduped).toBe(true);
  expect(duplicate.id).toBe(saved.id);
  expect(await indexNvidia(store,saved.id)).toBe(0);
  expect(calls.flat()).toHaveLength(chunks);
 }finally {store.close();rmSync(dir,{recursive:true,force:true});}
});
