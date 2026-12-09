import {
  chmodSync,existsSync, lstatSync, mkdirSync, readFileSync, readdirSync,
  renameSync, writeFileSync, unlinkSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, isAbsolute, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

type Installation={version:1;path:string};
const CONFIG='extension-install.json';
const MARK='SCIMEM Local';

export function bundledExtensionPath(){
  return fileURLToPath(new URL('../assets/chrome-extension/',import.meta.url));
}

function mustBeNormalDirectory(path:string){
  if(!existsSync(path))return;
  const stat=lstatSync(path);
  if(stat.isSymbolicLink())throw new Error('Refusing symbolic-link extension destination');
  if(!stat.isDirectory())throw new Error('Extension destination must be a directory');
}

function readManifest(path:string){
  const manifestPath=join(path,'manifest.json');
  if(!existsSync(manifestPath))return null;
  if(lstatSync(manifestPath).isSymbolicLink())throw new Error('Refusing symbolic-link extension manifest');
  const manifest:unknown=JSON.parse(readFileSync(manifestPath,'utf8'));
  if(!manifest||typeof manifest!=='object'||Array.isArray(manifest))throw new Error('Invalid extension manifest');
  return manifest as {name?:string;manifest_version?:number};
}

function filesAt(root:string,inside=''):string[]{
  const files:string[]=[];
  for(const item of readdirSync(join(root,inside),{withFileTypes:true})){
    if(item.isSymbolicLink())throw new Error('Refusing symbolic-link bundled extension asset');
    const name=join(inside,item.name);
    if(item.isDirectory())files.push(...filesAt(root,name));
    else if(item.isFile())files.push(name);
  }
  return files;
}

function configAt(home:string){return join(home,CONFIG);}

export function configuredExtensionPath(home:string):string|null{
  const path=configAt(home);
  if(!existsSync(path))return null;
  if(lstatSync(path).isSymbolicLink())throw new Error('Invalid extension configuration symbolic link');
  const data:unknown=JSON.parse(readFileSync(path,'utf8'));
  if(!data||typeof data!=='object')throw new Error('Invalid extension configuration');
  const setting=data as Partial<Installation>;
  if(setting.version!==1||typeof setting.path!=='string'||!isAbsolute(setting.path))throw new Error('Invalid extension installation path');
  return setting.path;
}

/** Sync into the same Chrome-loaded unpacked directory. Never remove user data, tokens or old assets.
 * A new build is loaded when the user presses Reload in chrome://extensions.
 */
export function installUnpackedExtension(source:string,destination:string,home:string){
  const from=resolve(source),to=resolve(destination);
  if(from===to||relative(from,to)===''||to==='/'||to===dirname(to))
    throw new Error('Invalid extension destination');
  mustBeNormalDirectory(from);
  const manifest=readManifest(from);
  if(manifest?.name!==MARK||manifest.manifest_version!==3)
    throw new Error('Bundled extension must be SCIMEM Local (Chrome Manifest V3)');
  mustBeNormalDirectory(to);
  const existing=existsSync(to)?readManifest(to):null;
  if(existing&&existing.name!==MARK)
    throw new Error('Refusing to overwrite an unrelated Chrome extension');
  mkdirSync(to,{recursive:true,mode:0o700});
  const files=filesAt(from);
  // Set HTML and manifest last so a mid-copy Chrome reload has fewer mixed-version assets.
  files.sort((a,b)=>Number(a==='manifest.json'||a==='sidepanel.html')-Number(b==='manifest.json'||b==='sidepanel.html'));
  let updated=false;
  for(const name of files){
    const src=join(from,name),dest=join(to,name);
    mkdirSync(dirname(dest),{recursive:true});
    if(existsSync(dest)){
      if(lstatSync(dest).isSymbolicLink()||!lstatSync(dest).isFile())
        throw new Error('Refusing unsafe existing extension asset: '+name);
      if(readFileSync(src).equals(readFileSync(dest)))continue;
    }
    const temp=dest+'.'+randomBytes(5).toString('hex')+'.tmp';
    try{writeFileSync(temp,readFileSync(src),{flag:'wx',mode:0o644});renameSync(temp,dest);}
    finally{if(existsSync(temp))unlinkSync(temp);}
    updated=true;
  }
  mkdirSync(home,{recursive:true,mode:0o700});
  const config=configAt(home);
  if(existsSync(config)&&lstatSync(config).isSymbolicLink())throw new Error('Refusing unsafe extension configuration');
  const temp=config+'.'+randomBytes(5).toString('hex')+'.tmp';
  try{
    writeFileSync(temp,JSON.stringify({version:1,path:to} satisfies Installation)+'\n',{flag:'wx',mode:0o600});
    renameSync(temp,config);chmodSync(config,0o600);
  }finally{if(existsSync(temp))unlinkSync(temp);}
  return {path:to,updated,files:files.length,action:updated?'Updated unpacked extension — reload it in chrome://extensions':'Extension already up to date'};
}

export function refreshUnpackedExtension(source:string,home:string){
  const path=configuredExtensionPath(home);
  return path?installUnpackedExtension(source,path,home):null;
}
