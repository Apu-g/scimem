import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync, chmodSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';

export type ProviderName = 'nvidia' | 'groq' | 'openrouter';
const envNames:Record<ProviderName,string> = {
  nvidia:'NVIDIA_API_KEY',groq:'GROQ_API_KEY',openrouter:'OPENROUTER_API_KEY',
};
const models:Record<ProviderName,string> = {
  nvidia:'nvidia/nemotron-3.5-embed-1b',
  groq:'openai/gpt-oss-120b',
  openrouter:'openai/gpt-4o-mini',
};
const modelEnv:Record<ProviderName,string> = {
  nvidia:'NVIDIA_EMBED_MODEL',groq:'GROQ_MODEL',openrouter:'OPENROUTER_MODEL',
};
const providers:ProviderName[]=['nvidia','groq','openrouter'];
const defaultHome=()=>process.env.SCIMEM_HOME || join(homedir(),'.scimem');

export function isProviderName(name:unknown):name is ProviderName {
  return typeof name==='string' && providers.includes(name as ProviderName);
}

function pathFor(home:string) {return join(home,'providers.json');}
function storedKeys(home:string):Partial<Record<ProviderName,string>> {
  const file=pathFor(home);
  if(!existsSync(file))return {};
  if(!lstatSync(file).isFile())throw new Error('SCIMEM provider key file must be a regular file');
  chmodSync(file,0o600);
  const data=JSON.parse(readFileSync(file,'utf8')) as unknown;
  if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Invalid provider configuration');
  const result:Partial<Record<ProviderName,string>>={};
  for(const provider of providers){
    const value=(data as Record<string,unknown>)[provider];
    if(typeof value==='string'&&value.length>0)result[provider]=value;
  }
  return result;
}
export function getProviderKey(provider:ProviderName,home=defaultHome()):string|null {
  const env=process.env[envNames[provider]]?.trim();
  const saved=storedKeys(home)[provider];
  // Dashboard-managed keys take precedence, while environment keys remain a fallback.
  return saved||env||null;
}
export function providerModel(provider:ProviderName):string {
  return process.env[modelEnv[provider]]?.trim()||models[provider];
}
export function providerStatuses(home=defaultHome()) {
  const saved=storedKeys(home);
  return Object.fromEntries(providers.map(provider=>[
    provider,{configured:Boolean(saved[provider]||process.env[envNames[provider]]?.trim()),
      source:saved[provider]?'dashboard':process.env[envNames[provider]]?'environment':'none',
      model:providerModel(provider)},
  ])) as Record<ProviderName,{configured:boolean;source:string;model:string}>;
}
export function setProviderKey(provider:ProviderName,key:string|null,home=defaultHome()) {
  if(!isProviderName(provider))throw new Error('Unknown provider');
  if(key!==null && (typeof key!=='string'||key.trim().length<10||key.length>512||/[\r\n]/.test(key)))
    throw new Error('API key must be 10–512 characters on one line');
  mkdirSync(home,{recursive:true,mode:0o700});
  chmodSync(home,0o700);
  const keys=storedKeys(home);
  if(key===null)delete keys[provider];else keys[provider]=key.trim();
  const path=pathFor(home);
  const temp=join(dirname(path),'.providers-'+randomBytes(8).toString('hex')+'.tmp');
  try {
    writeFileSync(temp,JSON.stringify(keys)+'\n',{flag:'wx',mode:0o600});
    chmodSync(temp,0o600);
    renameSync(temp,path);
    chmodSync(path,0o600);
  } finally {rmSync(temp,{force:true});}
  return providerStatuses(home);
}

/** Available only through the owner-authenticated loopback dashboard. Never reveal environment keys. */
export function getDashboardProviderKey(provider:ProviderName,home=defaultHome()):string|null {
  if(!isProviderName(provider))throw new Error('Unknown provider');
  return storedKeys(home)[provider]??null;
}

const verificationUrls:Record<ProviderName,string>={
  openrouter:'https://openrouter.ai/api/v1/key',
  groq:'https://api.groq.com/openai/v1/models',
  nvidia:'https://integrate.api.nvidia.com/v1/models',
};
export async function testProviderConnection(provider:ProviderName,home=defaultHome()){
  if(!isProviderName(provider))throw new Error('Unknown provider');
  const configured=Boolean(getProviderKey(provider,home));
  const testedAt=new Date().toISOString();
  if(!configured)return {configured:false,connected:false,testedAt,message:'No API key configured'};
  try{
    const response=await fetch(verificationUrls[provider],{
      method:'GET',headers:{Authorization:'Bearer '+getProviderKey(provider,home)},
      signal:AbortSignal.timeout(7_000),
    });
    if(response.ok)return {configured:true,connected:true,testedAt,message:'Provider credentials verified'};
    if(response.status===401||response.status===403)
      return {configured:true,connected:false,testedAt,message:'Provider rejected the API key (HTTP '+response.status+')'};
    return {configured:true,connected:false,testedAt,message:'Provider returned HTTP '+response.status+'. Check its service status or account permissions.'};
  }catch {
    return {configured:true,connected:false,testedAt,message:'Could not reach provider or the connection timed out'};
  }
}
