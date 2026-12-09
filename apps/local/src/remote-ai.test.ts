import { afterEach, describe, expect, it, vi } from 'vitest';
import { planWithGroq, synthesizeWithOpenRouter } from './ai.js';

afterEach(()=>{vi.unstubAllGlobals();delete process.env.GROQ_API_KEY;delete process.env.OPENROUTER_API_KEY;});

describe('explicit provider-assisted context retrieval',()=>{
  it('grounds Raspberry Pi camera commands in current Raspberry Pi documentation',async()=>{
    process.env.OPENROUTER_API_KEY='test-router-key-012345678901';
    const fetchMock=vi.fn(async(_url:string,init:RequestInit)=>{
      const body=JSON.parse(String(init.body)) as {messages:Array<{content:string}>};
      const all=body.messages.map(m=>m.content).join(' ');
      expect(all).toContain('rpicam-hello');
      expect(all).toContain('Bookworm');
      return {ok:true,json:async()=>({choices:[{message:{content:'Use rpicam-hello to test the camera.'}}]})};
    });
    vi.stubGlobal('fetch',fetchMock);
    const {answerQuestion}=await import('./ai.js');
    expect(await answerQuestion('openrouter','How do I test my RPi camera from the terminal?',null)).toContain('rpicam-hello');
  });
  it('uses Groq only on explicit request and validates search queries',async()=>{
    process.env.GROQ_API_KEY='gsk_test_example_key_123456789';
    const fetchMock=vi.fn(async()=>({
      ok:true,json:async()=>({choices:[{message:{content:'["Scimem source project", "session save MCP"]'}}]}),
    }));
    vi.stubGlobal('fetch',fetchMock);
    const queries=await planWithGroq('Where is the MCP source stored?');
    expect(queries).toEqual(['Scimem source project','session save MCP']);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('api.groq.com');
  });
  it('sends only redacted evidence with citations to OpenRouter',async()=>{
    process.env.OPENROUTER_API_KEY='sk-or-testkey_123456789123456789';
    const fetchMock=vi.fn(async(url:string,init:RequestInit)=>{
      expect(url).toContain('openrouter.ai');
      expect(init.body).toBeTruthy();
      return {ok:true,json:async()=>({choices:[{message:{content:'The project is Scimem [1].'}}]})};
    });
    vi.stubGlobal('fetch',fetchMock);
    const result=await synthesizeWithOpenRouter('Where is it?', 'Secret sk-abcdefghijklmnopqrstuvwxyz12345\n[1] Evidence');
    expect(result).toContain('Scimem [1]');
    const body=JSON.stringify(fetchMock.mock.calls[0]?.[1]);
    expect(body).not.toContain('sk-abcdefghijklmnopqrstuvwxyz12345');
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('openrouter.ai');
  });
});
