import {describe,it,expect} from 'vitest';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Client,InMemoryTransport} from '@modelcontextprotocol/client';
import {LocalStore} from './store.js';
import {McpProjectSession} from './mcp-project-session.js';
import {makeScimemMcp} from './mcp.js';

describe('MCP client-scoped project connection to the shared memory database',()=>{
  it('persists explicit project selection, rejects unknown projects and revokes it on disconnect',()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-session-'));
    const store=new LocalStore(':memory:');
    store.capture({project:'arkeye',title:'Hitodama',content:'Hitodama is a voice-first desktop AI companion.'});
    try{
      const session=new McpProjectSession(home,'opencode');
      expect(session.status(store).connected).toBe(false);
      expect(()=>session.requireProject(store,'arkeye')).toThrow(/disconnected/i);
      expect(()=>session.connect(store,'unknown')).toThrow(/does not exist/i);
      expect(session.connect(store,'arkeye').project).toBe('arkeye');
      expect(new McpProjectSession(home,'opencode').status(store).project).toBe('arkeye');
      expect(statSync(join(home,'mcp-active-projects','opencode.json')).mode&0o777).toBe(0o600);
      expect(()=>session.requireProject(store,'opencv')).toThrow(/Cannot access/);
      expect(new McpProjectSession(home,'codex').status(store).connected).toBe(false);
      expect(session.disconnect().connected).toBe(false);
      expect(()=>new McpProjectSession(home,'opencode').requireProject(store)).toThrow(/disconnected/i);
    }finally{store.close();rmSync(home,{recursive:true,force:true});}
  });

  it('dashboard/extension SQLite writes become visible to MCP while preserving full source and citations',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-database-sharing-'));
    const filename=join(home,'memory.sqlite');
    const browser=new LocalStore(filename);
    const saved=browser.capture({project:'arkeye',title:'Hitodama browser page',url:'https://example.org/hitodama',
      platform:'chatgpt',content:'Hitodama is a desktop assistant. The captured conversation discusses voice controls.'});
    const mcpStore=new LocalStore(filename);
    const server=makeScimemMcp(mcpStore,{requireProjectConnection:true,clientId:'codex',sessionHome:home});
    const client=new Client({name:'shared-db',version:'0.3.0'});
    const [ct,st]=InMemoryTransport.createLinkedPair();
    try{
      await Promise.all([server.connect(st),client.connect(ct)]);
      expect((await client.callTool({name:'scimem_search',arguments:{question:'Hitodama'}})).isError).toBe(true);
      expect((await client.callTool({name:'scimem_connect',arguments:{project:'arkeye'}})).isError).not.toBe(true);
      const found=await client.callTool({name:'scimem_search',arguments:{question:'Hitodama'}});
      expect(JSON.stringify(found.content)).toContain(saved.id);
      expect(JSON.stringify(found.content)).toContain('https://example.org/hitodama');
      const read=await client.callTool({name:'scimem_source_read',arguments:{sourceId:saved.id}});
      expect(JSON.stringify(read.content)).toContain('captured conversation discusses voice');
      await client.callTool({name:'scimem_disconnect',arguments:{}});
      expect((await client.callTool({name:'scimem_source_read',arguments:{sourceId:saved.id}})).isError).toBe(true);
      expect(browser.readSource('arkeye',saved.id)?.content).toContain('voice controls');
    }finally{
      await client.close();await server.close();mcpStore.close();browser.close();
      rmSync(home,{recursive:true,force:true});
    }
  });
  it('uses no project data while disconnected; one client cannot read another client project',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-mcp-gates-'));
    const store=new LocalStore(':memory:');
    const arkeye=store.capture({project:'arkeye',title:'Hitodama research',content:'Hitodama is a voice-first desktop application, saved from a browser.',url:'https://example.org/hitodama'});
    const opencv=store.capture({project:'opencv',title:'Optics note',content:'The IMX477 sensor has a rolling shutter.',url:'https://example.org/optics'});
    const clients:Array<{server:ReturnType<typeof makeScimemMcp>;client:Client}>=[];
    async function connectClient(clientId:string){
      const server=makeScimemMcp(store,{requireProjectConnection:true,clientId,sessionHome:home});
      const client=new Client({name:clientId,version:'0.3.0'});
      const [ct,st]=InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(st),client.connect(ct)]);
      clients.push({server,client});
      return client;
    }
    try{
      const opencode=await connectClient('opencode'),codex=await connectClient('codex');
      const prompts=await opencode.listPrompts();
      expect(prompts.prompts.map(p=>p.name)).toEqual(['ask_memory']);

      const opencvRead=()=>opencode.callTool({name:'scimem_source_read',arguments:{sourceId:opencv.id,project:'opencv'}});
      expect((await opencode.callTool({name:'scimem_search',arguments:{question:'Hitodama',project:'arkeye'}})).isError).toBe(true);
      expect((await opencode.callTool({name:'scimem_trace',arguments:{project:'arkeye'}})).isError).toBe(true);
      expect((await opencode.callTool({name:'scimem_source_locate',arguments:{sourceId:opencv.id}})).isError).toBe(true);
      const disconnectedStatus=await opencode.callTool({name:'scimem_connection_status',arguments:{}});
      expect(JSON.parse((disconnectedStatus.content as Array<{text:string}>)[0]!.text).connected).toBe(false);
      const connected=await opencode.callTool({name:'scimem_connect',arguments:{project:'arkeye'}});
      expect(connected.isError).not.toBe(true);
      const hits=await opencode.callTool({name:'scimem_search',arguments:{question:'Hitodama'}});
      expect(JSON.stringify(hits.content)).toContain(arkeye.id);
      expect((await opencvRead()).isError).toBe(true);
      expect((await opencode.callTool({name:'scimem_search_all',arguments:{question:'Hitodama'}})).isError).toBe(true);
      expect((await opencode.callTool({name:'scimem_source_locate',arguments:{sourceId:opencv.id}})).isError).toBe(true);
      expect((await opencode.callTool({name:'scimem_source_copy',arguments:{sourceId:opencv.id,project:'arkeye'}})).isError).toBe(true);
      expect((await codex.callTool({name:'scimem_search',arguments:{question:'Hitodama'}})).isError).toBe(true);
      const codexConnect=await codex.callTool({name:'scimem_connect',arguments:{project:'opencv'}});
      expect(codexConnect.isError).not.toBe(true);
      const result=await codex.callTool({name:'scimem_search',arguments:{question:'IMX477'}});
      expect(JSON.stringify(result.content)).toContain(opencv.id);
      const disconnect=await opencode.callTool({name:'scimem_disconnect',arguments:{}});
      expect(disconnect.isError).not.toBe(true);
      expect((await opencode.callTool({name:'scimem_answer_saved',arguments:{question:'Hitodama'}})).isError).toBe(true);
      expect((await opencode.callTool({name:'scimem_get_context',arguments:{question:'Hitodama'}})).isError).toBe(true);
      const s=await opencode.callTool({name:'scimem_status',arguments:{}});
      expect(JSON.stringify(s.content)).toContain('Disconnected');
      expect((await codex.callTool({name:'scimem_source_read',arguments:{sourceId:opencv.id}})).isError).not.toBe(true);
    }finally{
      for(const item of clients){await item.client.close();await item.server.close();}
      store.close();rmSync(home,{recursive:true,force:true});
    }
  });
});
