import {it,expect,vi,afterEach} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {LocalStore} from './store.js';
import {askMemory} from './workflow.js';

const originals={home:process.env.SCIMEM_HOME,router:process.env.OPENROUTER_API_KEY,groq:process.env.GROQ_API_KEY};
afterEach(()=>{
 vi.unstubAllGlobals();
 if(originals.home===undefined)delete process.env.SCIMEM_HOME;else process.env.SCIMEM_HOME=originals.home;
 if(originals.router===undefined)delete process.env.OPENROUTER_API_KEY;else process.env.OPENROUTER_API_KEY=originals.router;
 if(originals.groq===undefined)delete process.env.GROQ_API_KEY;else process.env.GROQ_API_KEY=originals.groq;
});

it('falls back from a failed OpenRouter answer to configured Groq while retaining a warning',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'scimem-remote-fallback-'));
 process.env.SCIMEM_HOME=dir;
 process.env.OPENROUTER_API_KEY='test-router-012345678901';
 process.env.GROQ_API_KEY='test-groq-012345678901';
 const calls:string[]=[];
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
  calls.push(url);
  if(url.includes('openrouter.ai'))return {ok:false,status:401};
  return {ok:true,json:async()=>({choices:[{message:{content:'Run `rpicam-hello`.'}}]})};
 }));
 const store=new LocalStore(':memory:');
 try{
  const result=await askMemory(store,{project:'QA',question:'What command tests the Pi CSI camera?',budget:1000,responseMode:'answer',requireEvidence:false});
  expect(result.answerMode).toBe('remote-groq');
  expect(result.answer).toContain('rpicam-hello');
  expect(result.warnings.some(w=>w.includes('openrouter answer failed'))).toBe(true);
  expect(calls).toHaveLength(2);
 }finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
