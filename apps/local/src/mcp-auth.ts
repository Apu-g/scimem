import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,chmodSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {homedir} from 'node:os';
import {McpPairingManager} from './mcp-pairing.js';

export const mcpHome=()=>process.env.SCIMEM_HOME||join(homedir(),'.scimem');
export const mcpBaseUrl=()=> 'http://127.0.0.1:'+(process.env.SCIMEM_PORT||'4318');
type Options={home?:string;baseUrl?:string};

export function readMcpCredential(client:string,home=mcpHome()):string|null{
  if(!McpPairingManager.validClient(client))throw new Error('Invalid MCP client ID');
  const path=join(home,'mcp-credentials',client+'.json');
  if(!existsSync(path))return null;
  chmodSync(path,0o600);
  const parsed=JSON.parse(readFileSync(path,'utf8')) as {client?:string;token?:string};
  if(parsed.client!==client||!/^[a-f0-9]{64}$/.test(parsed.token||''))throw new Error('Invalid MCP credential for '+client);
  return parsed.token!;
}
export function saveMcpCredential(client:string,token:string,home=mcpHome()){
  if(!McpPairingManager.validClient(client)||!/^[a-f0-9]{64}$/.test(token))throw new Error('Invalid MCP client credential');
  const dir=join(home,'mcp-credentials');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const target=join(dir,client+'.json');
  const temp=target+'.'+randomBytes(5).toString('hex')+'.tmp';
  writeFileSync(temp,JSON.stringify({client,token},null,2)+'\n',{flag:'wx',mode:0o600});
  renameSync(temp,target);
  chmodSync(target,0o600);
}
export async function claimMcpCode(client:string,code:string,options:Options={}):Promise<string>{
  if(!McpPairingManager.validClient(client))throw new Error('Invalid MCP client ID');
  if(!/^[A-Z2-9]{8}$/i.test(code.trim()))throw new Error('Pairing code must be eight characters');
  const baseUrl=options.baseUrl||mcpBaseUrl();
  let response:Response;
  try{
    response=await fetch(baseUrl+'/api/v1/pair/mcp/claim',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({client,code:code.trim().toUpperCase()}),
      signal:AbortSignal.timeout(4000),
    });
  }catch{throw new Error('Scimem local server is offline. Run scimem start and open its dashboard.');}
  if(!response.ok){
    const result=await response.json().catch(()=>({error:'Pairing failed'})) as {error?:string};
    throw new Error(result.error||'MCP code was rejected');
  }
  const result=await response.json() as {token?:string;client?:string};
  if(result.client!==client||!/^[a-f0-9]{64}$/.test(result.token||''))throw new Error('Unexpected MCP pairing response');
  saveMcpCredential(client,result.token!,options.home||mcpHome());
  return result.token!;
}
export async function verifyMcpConnection(client:string,options:Options={}):Promise<void>{
  const token=readMcpCredential(client,options.home||mcpHome());
  if(!token)throw new Error('MCP client "'+client+'" is not paired. Run scimem connect '+client+' and get a code from the dashboard.');
  try{
    const response=await fetch((options.baseUrl||mcpBaseUrl())+'/api/v1/pair/mcp/session',{
      headers:{Authorization:'Bearer '+token,'X-SCIMEM-MCP-Client':client},
      signal:AbortSignal.timeout(1700),
    });
    if(!response.ok)throw new Error('MCP credentials were rejected (HTTP '+response.status+'). Pair again from the dashboard.');
    const payload=await response.json() as {ok?:boolean;client?:string};
    if(payload.ok!==true||payload.client!==client)throw new Error('Unexpected MCP session response');
  }catch(error){
    if(error instanceof Error&&/rejected|Unexpected/.test(error.message))throw error;
    throw new Error('Scimem local server is not running or cannot be reached. Run scimem start and retry.');
  }
}
