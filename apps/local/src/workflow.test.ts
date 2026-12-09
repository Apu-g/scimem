import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { LocalStore } from './store.js';
import { askMemory, indexNvidia } from './workflow.js';

describe('offline memory workflow', () => {
  it('returns citations and a compact pack without external APIs', async () => {
    const dir=mkdtempSync(join(tmpdir(),'scimem-workflow-'));
    const store=new LocalStore(join(dir,'store.db'));
    try{
      store.capture({project:'Research',title:'Retrieval decision',content:'Decision: The retrieval index must use FTS5. Never send private notes to a provider without opt-in.',url:'https://example.com/retrieval'});
      const result=await askMemory(store,{project:'Research',question:'What index should retrieval use?',budget:240});
      expect(result.pack.sources[0]?.title).toBe('Retrieval decision');
      expect(result.pack.markdown).toContain('FTS5');
      expect(result.answer).toBeNull();
      expect(result.pack.compiledTokens).toBeLessThanOrEqual(240);
    } finally {store.close();rmSync(dir,{recursive:true,force:true});}
  });
  it('returns host-model-ready evidence without calling a second answer provider',async()=>{
    const store=new LocalStore(':memory:');
    const remoteFetch=vi.fn();
    vi.stubGlobal('fetch',remoteFetch);
    try {
      store.capture({project:'Research',title:'Decision log',content:'Decision: keep SQLite local and cite every saved source.'});
      const result=await askMemory(store,{project:'Research',question:'What is the SQLite decision?',budget:400});
      expect(result.answerMode).toBe('host-model');
      expect(result.answer).toBeNull();
      expect(result.retrieval.method).toBe('local lexical BM25');
      expect(remoteFetch).not.toHaveBeenCalled();
    } finally {vi.unstubAllGlobals();store.close();}
  });
  it('answers recently captured Wikipedia biography questions with a relevant cited compact handoff',async()=>{
    const store=new LocalStore(':memory:');
    const irrelevant=store.capture({project:'opencv',title:'Arkeye application overview',
      content:'Live monitor project view with inventory and scan history.'});
    const wikipedia=store.capture({project:'opencv',title:'Rajinikanth',
      url:'https://en.wikipedia.org/wiki/Rajinikanth',
      content:'Rajinikanth was born Shivaji Rao Gaikwad and is an Indian actor predominantly in Tamil cinema.\n\n'+
        'The actor has a long film career and public biography. '.repeat(200)});
    try{
      const result=await askMemory(store,{
        project:'opencv',question:'Who is Rajnikanth based on our project?',budget:3000,
        responseMode:'evidence',allowRemoteAnswer:false,enhanceHandoff:false,
      });
      expect(result.grounding.status).toBe('evidence_available');
      expect(result.pack.sources[0]?.sourceId).toBe(wikipedia.id);
      expect(result.pack.sources.some(x=>x.sourceId===irrelevant.id)).toBe(false);
      expect(result.pack.markdown).toContain('Shivaji Rao Gaikwad');
      expect(result.pack.markdown).toContain('https://en.wikipedia.org/wiki/Rajinikanth');
      expect(result.pack.markdown).toContain('Source ID: '+wikipedia.id);
      expect(result.compactHandoffMarkdown).toContain('Rajinikanth');
      expect(result.compactHandoffMarkdown).not.toContain('## Complete captured source transcripts');
      expect(result.handoffMarkdown).toContain('## Complete captured source transcripts');
      expect(result.handoffMarkdown.match(/### Source \d+: Rajinikanth/g)).toHaveLength(1);
      expect(result.handoffMarkdown).not.toContain('### Source 2: Rajinikanth');
    }finally{store.close();}
  });
  it('appends each complete original source only once even when many search chunks come from it',async()=>{
    const store=new LocalStore(':memory:');
    const content=Array.from({length:36},(_,i)=>
      'Rajinikanth biographical chapter '+i+': a distinct event in Tamil cinema history. '+
      'The narrative details his movies and professional experiences for source section '+i+'. '+
      'This event is recorded with original context instead of deleting any text.').join('\n\n');
    store.capture({project:'opencv',title:'Rajinikanth',url:'https://en.wikipedia.org/wiki/Rajinikanth',content});
    try{
      const result=await askMemory(store,{project:'opencv',question:'Who is rajnikanth?',budget:3000,
        responseMode:'evidence',allowRemoteAnswer:false});
      expect(result.pack.sources.length).toBeGreaterThan(1);
      expect(result.handoffMarkdown.match(/### Source \d+: Rajinikanth/g)).toHaveLength(1);
      expect(result.handoffMarkdown).toContain('biographical chapter 35');
      expect(result.compactHandoffMarkdown).not.toContain('biographical chapter 35');
    }finally{store.close();}
  });
  it('batches NVIDIA indexing and fuses semantic matches only after explicit opt-in',async()=>{
    const store=new LocalStore(':memory:');
    const previousKey=process.env.NVIDIA_API_KEY;
    process.env.NVIDIA_API_KEY='test-nvidia-key';
    const remoteFetch=vi.fn(async(_input:RequestInfo|URL,init?:RequestInit)=>{
      const body=JSON.parse(String(init?.body)) as {input:string[]};
      return {
        ok:true,
        json:async()=>({data:body.input.map((_,index)=>({index,embedding:[1,0,0]}))}),
      } as Response;
    });
    vi.stubGlobal('fetch',remoteFetch);
    try {
      const source=store.capture({
        project:'Research',title:'Long decision log',
        content:'SQLite decision local evidence '.repeat(520),
      });
      const indexed=await indexNvidia(store,source.id);
      expect(indexed).toBeGreaterThan(16);
      expect(remoteFetch).toHaveBeenCalledTimes(2);
      const result=await askMemory(store,{
        project:'Research',question:'What is the SQLite decision?',budget:500,remoteNvidia:true,
      });
      expect(result.answerMode).toBe('host-model');
      expect(result.retrieval.method).toBe('lexical+semantic RRF');
      expect(result.retrieval.semanticHits).toBeGreaterThan(0);
      expect(remoteFetch).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
      if(previousKey===undefined)delete process.env.NVIDIA_API_KEY;
      else process.env.NVIDIA_API_KEY=previousKey;
      store.close();
    }
  });
  it('expands evidence with Groq and synthesizes only after explicit OpenRouter opt-in',async()=>{
    const store=new LocalStore(':memory:');
    const beforeGroq=process.env.GROQ_API_KEY;
    const beforeRouter=process.env.OPENROUTER_API_KEY;
    process.env.GROQ_API_KEY='gsk_demo_key_123456789';
    process.env.OPENROUTER_API_KEY='sk_demo_router_123456789';
    const fetchMock=vi.fn(async(url:string)=>{
      if(url.includes('groq.com'))return {ok:true,json:async()=>({choices:[{message:{content:'["project architecture sqlite"]'}}]})};
      return {ok:true,json:async()=>({choices:[{message:{content:'SQLite is used locally [1].'}}]})};
    });
    vi.stubGlobal('fetch',fetchMock);
    try{
      store.capture({project:'Scimem',title:'Architecture choice',content:'The project architecture uses SQLite for all local sources.'});
      const result=await askMemory(store,{project:'Scimem',question:'Where is the project data?',budget:400,remoteGroq:true,remoteOpenRouter:true});
      expect(result.plannedQueries).toContain('project architecture sqlite');
      expect(result.answer).toContain('SQLite is used locally [1]');
      expect(result.answerMode).toBe('remote-openrouter');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    }finally{
      vi.unstubAllGlobals();
      if(beforeGroq===undefined)delete process.env.GROQ_API_KEY;else process.env.GROQ_API_KEY=beforeGroq;
      if(beforeRouter===undefined)delete process.env.OPENROUTER_API_KEY;else process.env.OPENROUTER_API_KEY=beforeRouter;
      store.close();
    }
  });
  it('returns grounded local excerpts without contacting configured remote models unless --ai is requested',async()=>{
    const store=new LocalStore(':memory:');
    const oldRouter=process.env.OPENROUTER_API_KEY;
    const oldNvidia=process.env.NVIDIA_API_KEY;
    process.env.OPENROUTER_API_KEY='test-router-123456789012';
    process.env.NVIDIA_API_KEY='nvapi-test-123456789012';
    const outbound=vi.fn();
    vi.stubGlobal('fetch',outbound);
    try{
      store.capture({project:'Arkeye',title:'Conveyor optics',content:'A triggered global-shutter industrial camera is preferred for the fast Arkeye conveyor.'});
      const result=await askMemory(store,{project:'Arkeye',question:'Which global-shutter camera is preferred?',responseMode:'answer',allowRemoteAnswer:false});
      expect(result.answerMode).toBe('local-excerpts');
      expect(result.answer).toContain('global-shutter');
      expect(result.pack.sources.length).toBeGreaterThan(0);
      expect(outbound).not.toHaveBeenCalled();
    } finally {
      store.close();
      vi.unstubAllGlobals();
      if(oldRouter===undefined)delete process.env.OPENROUTER_API_KEY;else process.env.OPENROUTER_API_KEY=oldRouter;
      if(oldNvidia===undefined)delete process.env.NVIDIA_API_KEY;else process.env.NVIDIA_API_KEY=oldNvidia;
    }
  });
  it('never guesses answers for absent evidence',async()=>{
    const store=new LocalStore(':memory:');
    try {
      const result=await askMemory(store,{project:'missing',question:'What is the secret?',budget:300});
      expect(result.pack.sources).toHaveLength(0);
      expect(result.answer).toBeNull();
    }finally{store.close();}
  });
});