import {describe,it,expect} from 'vitest';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LocalStore} from './store.js';
import {PairingManager} from './pairing.js';
import {McpPairingManager} from './mcp-pairing.js';
import {createLocalServer} from './server.js';
import {Client,InMemoryTransport} from '@modelcontextprotocol/client';
import {makeScimemMcp} from './mcp.js';
import {claimMcpCode,verifyMcpConnection,readMcpCredential} from './mcp-auth.js';

describe('MCP dashboard pairing and local server gate',()=>{
  it('issues scoped one-use codes, persists hashes, and rejects wrong clients, replays and brute force',()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-mcp-pair-'));
    try {
      const pairing=new McpPairingManager(home);
      const {code,expiresAt}=pairing.begin('codex');
      expect(code).toMatch(/^[A-Z2-9]{8}$/);
      expect(expiresAt).toBeGreaterThan(Date.now());
      expect(()=>pairing.claim('opencode',code)).toThrow();
      const token=pairing.claim('codex',code);
      expect(token).toMatch(/^[a-f0-9]{64}$/);
      expect(pairing.authorized('codex',token)).toBe(true);
      expect(pairing.authorized('opencode',token)).toBe(false);
      expect(new McpPairingManager(home).authorized('codex',token)).toBe(true);
      expect(()=>pairing.claim('codex',code)).toThrow();
      const next=pairing.begin('claude');
      for(let i=0;i<5;i++)expect(()=>pairing.claim('claude','WRONG123')).toThrow();
      expect(()=>pairing.claim('claude',next.code)).toThrow(/attempt|limit/i);
      expect(statSync(join(home,'paired-mcp-clients.json')).mode&0o777).toBe(0o600);
    } finally{rmSync(home,{recursive:true,force:true});}
  });

  it('keeps extension codes distinct and requires a valid MCP token for the running bridge',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-mcp-http-'));
    const store=new LocalStore(':memory:');
    const server=createLocalServer(store,'owner-secret',{pairings:new PairingManager(home),mcpPairings:new McpPairingManager(home)});
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const addr=server.address();if(!addr||typeof addr==='string')throw Error('No port');
    const url='http://127.0.0.1:'+addr.port;
    const owner={Authorization:'Bearer owner-secret','Content-Type':'application/json'};
    try {
      expect((await fetch(url+'/api/v1/pair/mcp/start',{method:'POST',body:JSON.stringify({client:'codex'})})).status).toBe(401);
      const codeResponse=await fetch(url+'/api/v1/pair/mcp/start',{method:'POST',headers:owner,body:JSON.stringify({client:'codex'})});
      expect(codeResponse.status).toBe(200);
      const {code}=await codeResponse.json() as {code:string};
      const extensionFail=await fetch(url+'/api/v1/pair/claim',{method:'POST',headers:{Origin:'chrome-extension://'+'a'.repeat(32)},body:JSON.stringify({code})});
      expect(extensionFail.status).not.toBe(200);
      const token=await claimMcpCode('codex',code,{home,baseUrl:url});
      expect(readMcpCredential('codex',home)).toBe(token);
      await expect(verifyMcpConnection('codex',{home,baseUrl:url})).resolves.toBeUndefined();
      await expect(verifyMcpConnection('claude',{home,baseUrl:url})).rejects.toThrow();
      const session=await fetch(url+'/api/v1/pair/mcp/session',{headers:{Authorization:'Bearer '+token,'X-SCIMEM-MCP-Client':'opencode'}});
      expect(session.status).toBe(401);
      const replay=await fetch(url+'/api/v1/pair/mcp/claim',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,client:'codex'})});
      expect(replay.status).not.toBe(200);
    }finally{
      await new Promise<void>(resolve=>server.close(()=>resolve()));
      store.close();rmSync(home,{recursive:true,force:true});
    }
    await expect(verifyMcpConnection('codex',{home,baseUrl:url})).rejects.toThrow(/server|offline|running|connect/i);
  });
});

it('gates every MCP tool on a currently authorized running local server',async()=>{
  const store=new LocalStore(':memory:');
  const mcp=makeScimemMcp(store,{authorize:async()=>{throw new Error('Scimem local server is offline');}});
  const client=new Client({name:'offline-denied',version:'0.3.0'});
  const [left,right]=InMemoryTransport.createLinkedPair();
  try{
    await Promise.all([mcp.connect(right),client.connect(left)]);
    let denied=false;
    try{
      const result=await client.callTool({name:'scimem_projects',arguments:{}});
      denied=result.isError===true;
    }catch(error){denied=/offline/i.test(String(error));}
    expect(denied).toBe(true);
  }finally{await client.close();await mcp.close();store.close();}
});
