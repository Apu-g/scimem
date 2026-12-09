import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync,chmodSync} from 'node:fs';
import {join} from 'node:path';

const CHARSET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_TRIES=5;
const CLIENT=/^[a-z][a-z0-9_-]{0,39}$/;
interface Entry {client:string;hash:string;createdAt:string}

/** Dashboard-issued agent credentials are separate from extension pairing and never stored in the database. */
export class McpPairingManager {
  private path:string;
  private pending:{client:string;code:string;expiresAt:number;attempts:number}|null=null;
  private clients:Entry[]=[];
  constructor(home:string){
    mkdirSync(home,{recursive:true,mode:0o700});
    this.path=join(home,'paired-mcp-clients.json');
    if(existsSync(this.path)){
      chmodSync(this.path,0o600);
      const data:unknown=JSON.parse(readFileSync(this.path,'utf8'));
      if(!Array.isArray(data))throw new Error('Invalid paired MCP client file');
      this.clients=data.filter((x):x is Entry=>Boolean(x)&&typeof x==='object'&&
        typeof x.client==='string'&&CLIENT.test(x.client)&&typeof x.hash==='string'&&
        /^[a-f0-9]{64}$/.test(x.hash)&&typeof x.createdAt==='string');
    }
  }
  static validClient(client:string):boolean{return CLIENT.test(client);}
  begin(client:string){
    if(!CLIENT.test(client))throw new Error('Client ID must be lowercase letters, numbers, _ or -, starting with a letter');
    const code=Array.from(randomBytes(8),byte=>CHARSET[byte&31]).join('');
    const expiresAt=Date.now()+5*60_000;
    this.pending={client,code,expiresAt,attempts:0};
    return {client,code,expiresAt};
  }
  claim(client:string,code:string){
    if(!CLIENT.test(client))throw new Error('Invalid MCP client name');
    const pending=this.pending;
    if(!pending||Date.now()>pending.expiresAt)throw new Error('MCP pairing code expired or invalid');
    if(pending.attempts>=MAX_TRIES)throw new Error('MCP pairing attempt limit reached; generate another code');
    pending.attempts++;
    if(pending.client!==client||code.trim().toUpperCase()!==pending.code)throw new Error('Invalid MCP pairing code or target client');
    this.pending=null;
    const token=randomBytes(32).toString('hex');
    const hash=createHash('sha256').update(token).digest('hex');
    this.clients=[...this.clients.filter(x=>x.client!==client),{client,hash,createdAt:new Date().toISOString()}].slice(-40);
    const temp=this.path+'.'+process.pid+'.'+randomBytes(4).toString('hex')+'.tmp';
    writeFileSync(temp,JSON.stringify(this.clients,null,2)+'\n',{mode:0o600,flag:'wx'});
    renameSync(temp,this.path);
    chmodSync(this.path,0o600);
    return token;
  }
  authorized(client:string,token:string){
    if(!CLIENT.test(client)||!/^[a-f0-9]{64}$/.test(token))return false;
    const candidate=Buffer.from(createHash('sha256').update(token).digest('hex'));
    return this.clients.some(x=>x.client===client&&timingSafeEqual(Buffer.from(x.hash),candidate));
  }
}
