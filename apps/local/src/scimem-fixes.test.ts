import {describe,it,expect,vi} from 'vitest';
import {LocalStore} from './store.js';
import {makeScimemMcp} from './mcp.js';
import {Client,InMemoryTransport} from '@modelcontextprotocol/client';
import {askMemory} from './workflow.js';

describe('Scimem corrected OpenCode prompt',()=>{
  it('treats the first known project name in a single-argument ask as its dataset, not as the question',async()=>{
    const store=new LocalStore(':memory:');
    store.capture({project:'arkeye',title:'Hitodama UI capture',platform:'browser',content:'Hitodama is a voice-first Windows desktop AI application. It offers a UI and microphone interaction.'});
    const server=makeScimemMcp(store),client=new Client({name:'regression',version:'0.3.0'});
    const [ct,st]=InMemoryTransport.createLinkedPair();
    try{
      await Promise.all([server.connect(st),client.connect(ct)]);
      const listed=await client.listPrompts();
      const prompt=listed.prompts.find(x=>x.name==='ask_memory');
      expect(prompt?.arguments).toHaveLength(1);
      const result=await client.getPrompt({name:'ask_memory',arguments:{question:'arkeye what is hitodama'}});
      const text=JSON.stringify(result.messages);
      expect(text).toContain('project=\\"arkeye\\"');
      expect(text).toContain('question=\\"what is hitodama\\"');
      expect(text).not.toContain('project=\\"what\\"');
      expect(text.length).toBeLessThan(430);
    }finally{await client.close();await server.close();store.close();}
  });
});

describe('MCP uses host model, not dashboard AI keys',()=>{
  it('does not contact external AI for scimem_answer_saved and keeps tool response compact',async()=>{
    const previous=process.env.OPENROUTER_API_KEY;
    process.env.OPENROUTER_API_KEY='sk-or-v1-not-used-because-host-is-model';
    const fetchMock=vi.fn();
    vi.stubGlobal('fetch',fetchMock);
    const store=new LocalStore(':memory:');
    const huge='Hitodama is an AI desktop application.\n'+('Conversation background with historic details. '.repeat(210));
    store.capture({project:'arkeye',title:'Hitodama discussion',content:huge});
    const server=makeScimemMcp(store),client=new Client({name:'host-model-check',version:'0.3.0'});
    const [left,right]=InMemoryTransport.createLinkedPair();
    try{
      await Promise.all([server.connect(right),client.connect(left)]);
      const found=await client.callTool({name:'scimem_answer_saved',arguments:{project:'arkeye',question:'What is Hitodama?'}});
      expect(found.isError).not.toBe(true);
      expect(JSON.stringify(found.content)).toContain('Hitodama');
      expect(fetchMock).not.toHaveBeenCalled();
      const context=await client.callTool({name:'scimem_get_context',arguments:{project:'arkeye',question:'Hitodama',budget:500}});
      expect(context.isError).not.toBe(true);
      expect(JSON.stringify(context.content)).not.toContain('## Complete captured source transcripts');
    }finally{
      await client.close();await server.close();store.close();vi.unstubAllGlobals();
      if(previous===undefined)delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY=previous;
    }
  });
});

describe('full handoff with compressed summary',()=>{
  it('includes entire saved source content beyond the evidence budget, without changing the captured data',async()=>{
    const store=new LocalStore(':memory:');
    const content='Hitodama is a voice-first Windows application. '+('Extra full transcript line for historical context. '.repeat(70))+'\nTHE_FINAL_DECISION_ONLY_IN_THE_TAIL';
    const capture=store.capture({project:'arkeye',title:'Hitodama discussion',content,platform:'chat',url:'https://example.org/real-discussion'});
    try{
      const result=await askMemory(store,{project:'arkeye',question:'What is Hitodama?',budget:500,responseMode:'evidence',enhanceHandoff:false});
      expect(result.pack.sources.length).toBeGreaterThan(0);
      expect(result.handoffMarkdown).toContain('## Complete captured source transcripts');
      expect(result.handoffMarkdown).toContain('THE_FINAL_DECISION_ONLY_IN_THE_TAIL');
      expect(result.handoffMarkdown).toContain(capture.id);
      expect(store.readSource('arkeye',capture.id)?.content).toBe(content);
    }finally{store.close();}
  });
});
