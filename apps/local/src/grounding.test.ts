import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalStore } from './store.js';
import { askMemory } from './workflow.js';
import { makeScimemMcp } from './mcp.js';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';

const initialHome=process.env.SCIMEM_HOME;
const initialRouter=process.env.OPENROUTER_API_KEY;
const initialGroq=process.env.GROQ_API_KEY;
afterEach(()=>{
  vi.unstubAllGlobals();
  if(initialHome===undefined)delete process.env.SCIMEM_HOME;else process.env.SCIMEM_HOME=initialHome;
  if(initialRouter===undefined)delete process.env.OPENROUTER_API_KEY;else process.env.OPENROUTER_API_KEY=initialRouter;
  if(initialGroq===undefined)delete process.env.GROQ_API_KEY;else process.env.GROQ_API_KEY=initialGroq;
});

describe('source-grounded Arkeye retrieval',()=>{
  it('does not confuse generic camera references with evidence for global shutter models',()=>{
    const store=new LocalStore(':memory:');
    try {
      store.capture({project:'arkeye',title:'Generic camera wiring',content:'Camera wiring connects to USB and captures a video stream.'});
      store.capture({project:'Other',title:'Global shutter camera catalogue',content:'The global shutter module in this catalogue uses a particular industrial sensor.'});
      expect(store.search('arkeye','Which global shutter cameras should I use?')).toHaveLength(0);
      expect(store.search('Other','Which global shutter cameras should I use?').length).toBeGreaterThan(0);
    }finally{store.close();}
  });

  it('excludes very low cosine similarities from project semantic retrieval',()=>{
    const store=new LocalStore(':memory:');
    try {
      const source=store.capture({project:'arkeye',title:'USB cable notes',content:'Connect the camera with a standard USB cable.'});
      const chunk=store.chunksForSource(source.id)[0]!;
      store.putEmbedding(String(chunk.id),'test-model',[1,0,0]);
      expect(store.semanticSearch('arkeye','test-model',[0,1,0])).toHaveLength(0);
      expect(store.semanticSearch('arkeye','test-model',[1,0,0])).toHaveLength(1);
    }finally{store.close();}
  });

  it('does not send a source-only answer prompt to a general-knowledge model without matching evidence',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-no-evidence-'));
    process.env.SCIMEM_HOME=home;
    process.env.OPENROUTER_API_KEY='test-router-key-01234567890';
    delete process.env.GROQ_API_KEY;
    const remote=vi.fn();
    vi.stubGlobal('fetch',remote);
    const store=new LocalStore(':memory:');
    try{
      store.capture({project:'arkeye',title:'Generic camera wiring',content:'A camera needs a power cable.'});
      const out=await askMemory(store,{project:'arkeye',question:'Which global shutter cameras should I use?',responseMode:'answer'});
      expect(out.pack.sources).toHaveLength(0);
      expect(out.answer).toBeNull();
      expect(out.warnings.join(' ')).toMatch(/no matching|no relevant/i);
      expect(remote).not.toHaveBeenCalled();
    }finally{store.close();rmSync(home,{recursive:true,force:true});}
  });

  it('rejects a fabricated global-shutter model absent from the cited captured source',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-claims-'));
    process.env.SCIMEM_HOME=home;
    process.env.OPENROUTER_API_KEY='test-router-key-01234567890';
    delete process.env.GROQ_API_KEY;
    const remote=vi.fn(async()=>({ok:true,json:async()=>({choices:[{message:{content:'The Sony FX6 is a recommended global shutter camera for the Arkeye conveyor [1].'}}]})}));
    vi.stubGlobal('fetch',remote);
    const store=new LocalStore(':memory:');
    try{
      store.capture({project:'arkeye',title:'Conveyor imaging decision',
        content:'For the Arkeye conveyor, a global-shutter industrial camera is preferable, but no specific camera model has been selected.'});
      const out=await askMemory(store,{project:'arkeye',question:'Which global shutter camera is recommended?',responseMode:'answer',requireEvidence:true});
      expect(out.pack.sources).toHaveLength(1);
      expect(out.answerMode).toBe('local-excerpts');
      expect(out.answer).toContain('global-shutter industrial camera');
      expect(out.answer).not.toContain('FX6');
      expect(out.answer).toContain('[1]');
      expect(out.warnings.join(' ')).toMatch(/unsupported|outside|uncited|verification/i);
      expect(remote).toHaveBeenCalledTimes(1);
    }finally{store.close();rmSync(home,{recursive:true,force:true});}
  });

  it('marks missing MCP evidence explicitly instead of giving an answerable context dump',async()=>{
    const root=mkdtempSync(join(tmpdir(),'scimem-mcp-grounding-'));
    const store=new LocalStore(':memory:');
    store.capture({project:'arkeye',title:'Generic camera wiring',content:'A camera needs a power cable.'});
    const server=makeScimemMcp(store,{workspaceRoot:root});
    const client=new Client({name:'grounding-check',version:'0.3.0'});
    const [a,b]=InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([server.connect(b),client.connect(a)]);
      const res=await client.callTool({name:'scimem_get_context',arguments:{project:'arkeye',question:'Which global shutter cameras should I use?'}});
      expect(res.isError).not.toBe(true);
      const data=JSON.parse((res.content as Array<{text:string}>)[0]!.text) as {evidenceCount:number;grounding:{status:string;project:string}};
      expect(data.evidenceCount).toBe(0);
      expect(data.grounding.status).toBe('no_relevant_evidence');
      expect(data.grounding.project.toLowerCase()).toBe('arkeye');
      const direct=await client.callTool({name:'scimem_answer_saved',arguments:{project:'arkeye',question:'Which global shutter cameras should I use?'}});
      expect(direct.isError).not.toBe(true);
      const directData=JSON.parse((direct.content as Array<{text:string}>)[0]!.text) as {answer:string|null;grounding:{status:string}};
      expect(directData.answer).toBeNull();
      expect(directData.grounding.status).toBe('no_relevant_evidence');
    }finally{await client.close();await server.close();store.close();rmSync(root,{recursive:true,force:true});}
  });
});
