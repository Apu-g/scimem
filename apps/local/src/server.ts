import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { PairingManager } from './pairing.js';
import { McpPairingManager } from './mcp-pairing.js';
import { fileURLToPath } from 'node:url';
import type { LocalStore } from './store.js';
import { askMemory, indexNvidia } from './workflow.js';
import { createProjectReadme } from './project-export.js';
import { extractReadablePage, type ScrapeHints } from './scraper.js';
import { isProviderName, providerStatuses, setProviderKey, getDashboardProviderKey, testProviderConnection } from './provider-settings.js';
import { nvidiaModel } from './ai.js';

export const localHome = () => process.env.SCIMEM_HOME || join(homedir(),'.scimem');
export const databasePath = () => join(localHome(),'memory.sqlite');
export const localInstanceId = () => createHash('sha256').update(resolve(localHome())).digest('hex').slice(0,16);

export function loadToken() {
  const dir=localHome();
  mkdirSync(dir,{recursive:true,mode:0o700});
  const path=join(dir,'local-token');
  if(!existsSync(path)) {
    try {writeFileSync(path,randomBytes(32).toString('hex')+'\n',{flag:'wx',mode:0o600});}
    catch(e) {if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
  }
  chmodSync(path,0o600);
  const token=readFileSync(path,'utf8').trim();
  if(!/^[0-9a-f]{64}$/.test(token)) throw new Error('Invalid local token; inspect ~/.scimem/local-token');
  return token;
}

function send(res:ServerResponse,status:number,body:unknown,contentType='application/json; charset=utf-8') {
  res.writeHead(status,{
    'Content-Type':contentType, 'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer',
    'X-Frame-Options':'DENY',
  });
  res.end(typeof body==='string'?body:JSON.stringify(body));
}

function requestExtensionOrigin(req:IncomingMessage) {
  const origin=req.headers.origin||'';
  if(PairingManager.isExtensionOrigin(origin)) return origin;
  // Some Chromium follow-up GETs omit Origin. The extension supplies its
  // immutable runtime ID so its one-time paired token can still be identified.
  const id=req.headers['x-scimem-extension-id'];
  const asserted=typeof id==='string'?'chrome-extension://'+id:'';
  return !origin && PairingManager.isExtensionOrigin(asserted) ? asserted : null;
}

function authorized(req:IncomingMessage,token:string,pairings:PairingManager,extensionOrigin:string|null) {
  const supplied=(req.headers.authorization||'').replace(/^Bearer /i,'');
  if(extensionOrigin){
    const id=req.headers['x-scimem-installation-id'];
    return pairings.authorized(extensionOrigin,supplied,typeof id==='string'?id:undefined);
  }
  const a=Buffer.from(supplied),b=Buffer.from(token);
  return a.length===b.length && timingSafeEqual(a,b);
}

async function bodyJSON(req:IncomingMessage) {
  const parts:Uint8Array[]=[];let bytes=0;
  for await(const chunk of req) {
    bytes+=chunk.length;
    if(bytes>1_300_000) throw new Error('Payload exceeds 1.3 MB');
    parts.push(chunk as Uint8Array);
  }
  let value:unknown;
  try {value=JSON.parse(Buffer.concat(parts).toString('utf8')) as unknown;}
  catch {throw new Error('Invalid JSON body');}
  if(!value||typeof value!=='object'||Array.isArray(value)) throw new Error('JSON object required');
  return value as Record<string,unknown>;
}
const isString=(v:unknown):v is string=>typeof v==='string';

const PACKAGE_FILES = {
  extension: 'scimem-extension.zip',
  npm: 'scimem-0.3.0.tgz',
} as const;
type PackageId = keyof typeof PACKAGE_FILES;

export function createLocalServer(
  store:LocalStore,token:string,
  options: {pairings?:PairingManager;mcpPairings?:McpPairingManager;downloadsDir?:string;providersHome?:string}={} ,
) {
  const pairings=options.pairings??new PairingManager(localHome());
  const mcpPairings=options.mcpPairings??new McpPairingManager(localHome());
  const downloadsDir=options.downloadsDir??fileURLToPath(new URL('./downloads/',import.meta.url));
  return createServer(async(req,res)=>{
    try {
      const host=req.headers.host||'';
      if(!/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(host)) {
        return send(res,403,{error:'Forbidden host'});
      }
      const origin=req.headers.origin;
      const url=new URL(req.url||'/', 'http://'+host);
      const sameOrigin = !origin || origin==='http://'+host ||
        origin==='http://localhost:'+host.split(':')[1] ||
        origin==='http://127.0.0.1:'+host.split(':')[1];
      const extensionOrigin = requestExtensionOrigin(req);
      const claimPath = url.pathname==='/api/v1/pair/claim';
      if(!sameOrigin && !extensionOrigin) return send(res,403,{error:'Cross-origin access denied'});
      if(extensionOrigin && !claimPath && !pairings.isPairedOrigin(extensionOrigin)) {
        return send(res,403,{error:'Extension must be paired'});
      }
      if(extensionOrigin && origin) {
        res.setHeader('Access-Control-Allow-Origin',origin);
        res.setHeader('Vary','Origin');
        res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type, X-SCIMEM-Extension-ID, X-SCIMEM-Installation-ID');
        res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
      }
      if(req.method==='OPTIONS') {
        res.writeHead(204,{'Cache-Control':'no-store'});
        return res.end();
      }
      if(req.method==='GET' && url.pathname==='/api/v1/health') {
        return send(res,200,{ok:true,mode:'local',version:1,instanceId:localInstanceId()});
      }
      if(req.method==='GET' && (url.pathname==='/'||url.pathname==='/dashboard')) {
        const html=readFileSync(new URL('./dashboard.html',import.meta.url),'utf8')
          .replace('__SCIMEM_LOCAL_TOKEN__',JSON.stringify(token));
        res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'");
        return send(res,200,html,'text/html; charset=utf-8');
      }
      if(!url.pathname.startsWith('/api/v1/'))return send(res,404,{error:'Not found'});
      if(req.method==='POST' && claimPath) {
        if(!extensionOrigin) return send(res,403,{error:'Pair from a Chrome extension'});
        const data=await bodyJSON(req);
        if(typeof data.code!=='string' || data.code.length>32) return send(res,400,{error:'Pairing code required'});
        if(data.installationId!==undefined&&typeof data.installationId!=='string')return send(res,400,{error:'Invalid extension installation identity'});
        try {
          const extensionToken=pairings.claim(extensionOrigin!,data.code,typeof data.installationId==='string'?data.installationId:undefined);
          return send(res,200,{token:extensionToken,paired:true});
        }catch(error) {
          const message=(error as Error).message;
          return send(res,/limit/i.test(message)?429:400,{error:message});
        }
      }
      if(req.method==='POST' && url.pathname==='/api/v1/pair/mcp/claim') {
        if(extensionOrigin||origin)return send(res,403,{error:'MCP claim is restricted to the local CLI'});
        const data=await bodyJSON(req);
        if(typeof data.client!=='string'||typeof data.code!=='string')return send(res,400,{error:'Client and pairing code required'});
        try{return send(res,200,{client:data.client,token:mcpPairings.claim(data.client,data.code),paired:true});}
        catch(error){return send(res,400,{error:(error as Error).message});}
      }
      if(req.method==='GET' && url.pathname==='/api/v1/pair/mcp/session'){
        if(extensionOrigin||origin)return send(res,403,{error:'MCP session is restricted to the local CLI'});
        const client=req.headers['x-scimem-mcp-client'];
        const supplied=(req.headers.authorization||'').replace(/^Bearer /i,'');
        if(typeof client!=='string'||!mcpPairings.authorized(client,supplied))return send(res,401,{error:'MCP pairing required'});
        return send(res,200,{ok:true,client,instanceId:localInstanceId()});
      }
      if(!authorized(req,token,pairings,extensionOrigin)){
        return send(res,401,extensionOrigin
          ?{error:'Extension pairing expired or was replaced. Generate a new Extension pairing code in the local dashboard.',code:'extension_pairing_required'}
          :{error:'Local authorization required'});
      }
      if(req.method==='POST' && url.pathname==='/api/v1/pair/mcp/start') {
        if(extensionOrigin)return send(res,403,{error:'Owner-only operation'});
        const data=await bodyJSON(req);
        if(typeof data.client!=='string')return send(res,400,{error:'Client name required'});
        try{return send(res,200,mcpPairings.begin(data.client));}
        catch(error){return send(res,400,{error:(error as Error).message});}
      }
      if(req.method==='POST' && url.pathname==='/api/v1/pair/start') {
        // Only the locally opened dashboard may generate pairing codes.
        if(extensionOrigin) return send(res,403,{error:'Owner-only operation'});
        return send(res,200,pairings.begin());
      }
      if(req.method==='GET' && url.pathname==='/api/v1/packages') {
        const packages=Object.entries(PACKAGE_FILES).map(([id,filename])=>{
          const absolute=join(downloadsDir,filename);
          const ready=existsSync(absolute)&&statSync(absolute).isFile();
          return {id,filename,ready,installed:(id==='mcp'||id==='npm')&&process.env.SCIMEM_PACKAGED_MCP==='1',bytes:ready?statSync(absolute).size:0};
        });
        return send(res,200,{packages});
      }
      if(req.method==='GET' && url.pathname.startsWith('/api/v1/packages/')) {
        const id=url.pathname.slice('/api/v1/packages/'.length);
        if(!Object.hasOwn(PACKAGE_FILES,id))return send(res,404,{error:'Unknown package'});
        const filename=PACKAGE_FILES[id as PackageId];
        const absolute=join(downloadsDir,filename);
        if(!existsSync(absolute) || !statSync(absolute).isFile()){
          return send(res,503,{error:'Package not yet built. From the repository run: pnpm local:package'});
        }
        const file=readFileSync(absolute);
        res.writeHead(200,{
          'Content-Type':id==='npm'?'application/gzip':'application/zip',
          'Content-Disposition':'attachment; filename="'+filename+'"',
          'Content-Length':String(file.length),
          'Cache-Control':'no-store',
          'X-Content-Type-Options':'nosniff',
        });
        return res.end(file);
      }
      if(req.method==='GET' && url.pathname==='/api/v1/projects'){
        return send(res,200,{projects:store.projectOverview()});
      }
      if(req.method==='GET' && url.pathname==='/api/v1/stats'){
        return send(res,200,store.stats());
      }
      if(req.method==='GET' && url.pathname==='/api/v1/capabilities'){
        const providers=providerStatuses(options.providersHome);
        return send(res,200,{
          localRetrieval:true,providers,
          semanticSearch:{provider:'NVIDIA',configured:providers.nvidia.configured,
            model:providers.nvidia.model,remoteQueryOptInRequired:true},
          answerSynthesis:'host-model',
        });
      }
      if(req.method==='GET' && url.pathname==='/api/v1/providers'){
        if(extensionOrigin)return send(res,403,{error:'Owner-only operation'});
        return send(res,200,{providers:providerStatuses(options.providersHome)});
      }
      if(req.method==='GET' && url.pathname==='/api/v1/providers/key'){
        if(extensionOrigin)return send(res,403,{error:'Owner-only operation'});
        const provider=url.searchParams.get('provider');
        if(!isProviderName(provider))return send(res,400,{error:'Unknown provider'});
        const key=getDashboardProviderKey(provider,options.providersHome);
        return key?send(res,200,{provider,key}):send(res,404,{error:'No dashboard-saved key. Environment-managed keys cannot be revealed.'});
      }
      if(req.method==='POST' && url.pathname==='/api/v1/providers/test'){
        if(extensionOrigin)return send(res,403,{error:'Owner-only operation'});
        const input=await bodyJSON(req);
        if(!isProviderName(input.provider))return send(res,400,{error:'Unknown provider'});
        return send(res,200,await testProviderConnection(input.provider,options.providersHome));
      }
      if(req.method==='POST' && url.pathname==='/api/v1/providers'){
        if(extensionOrigin)return send(res,403,{error:'Owner-only operation'});
        const input=await bodyJSON(req);
        if(!isProviderName(input.provider)||(input.key!==null&&!isString(input.key))){
          return send(res,400,{error:'Provide provider and key string (or null to remove)'});
        }
        const providers=setProviderKey(input.provider,input.key,options.providersHome);
        return send(res,200,{ok:true,providers});
      }
      if(req.method==='GET' && url.pathname==='/api/v1/source'){
        const project=url.searchParams.get('project')?.trim()||'';
        const id=url.searchParams.get('id')?.trim()||'';
        if(!project || !/^[a-zA-Z0-9-]{8,100}$/.test(id))return send(res,400,{error:'Valid project and source ID required'});
        const source=store.readSource(project,id);
        return source?send(res,200,{source}):send(res,404,{error:'Source not found in this project'});
      }
      if(req.method==='GET' && url.pathname==='/api/v1/source/locate'){
        const id=url.searchParams.get('id')?.trim()||'';
        if(!/^[a-zA-Z0-9-]{8,100}$/.test(id))return send(res,400,{error:'Valid source ID required'});
        const source=store.locateSource(id);
        return source?send(res,200,{source}):send(res,404,{error:'Source ID not found in local memory'});
      }
      if(req.method==='POST' && url.pathname==='/api/v1/source/copy'){
        if(extensionOrigin)return send(res,403,{error:'Owner-only operation'});
        const input=await bodyJSON(req);
        if(!isString(input.sourceId)||!isString(input.project))return send(res,400,{error:'Source ID and destination project required'});
        return send(res,200,{ok:true,...store.copySource(input.sourceId,input.project)});
      }
      if(req.method==='GET' && url.pathname==='/api/v1/search'){
        const project=url.searchParams.get('project')?.trim()??'';
        const question=url.searchParams.get('q')?.trim()??'';
        const amount=Number(url.searchParams.get('limit')||8);
        if(!project||project.length>120||!question||question.length>4000)
          return send(res,400,{error:'Specify an existing project and a search question'});
        if(!Number.isSafeInteger(amount)||amount<1||amount>25)
          return send(res,400,{error:'Search limit must be between 1 and 25'});
        const hits=store.search(project,question,amount);
        return send(res,200,{project:store.getProject(project)?.name??project,question,hits:hits.map(hit=>({
          sourceId:hit.sourceId,chunkId:hit.chunkId,title:hit.title,url:hit.url,
          capturedAt:hit.capturedAt,score:hit.relevance,text:hit.text.slice(0,1500),
        }))});
      }
      if(req.method==='GET' && url.pathname==='/api/v1/trace'){
        const project=url.searchParams.get('project')||'';
        return send(res,200,{sources:store.trace(project).map(({content,...rest})=>({
          ...rest,preview:content.slice(0,1300),
        }))});
      }
      if(req.method==='GET' && url.pathname==='/api/v1/graph'){
        const project=url.searchParams.get('project')||'';
        return send(res,200,{links:store.links(project),sources:store.trace(project).map(s=>({
          id:s.id,projectId:s.projectId,title:s.title,url:s.url,platform:s.platform,capturedAt:s.capturedAt,
        }))});
      }
      if(req.method==='POST' && url.pathname==='/api/v1/capture'){
        const input=await bodyJSON(req);
        if(!isString(input.project)||!isString(input.title)||
          (input.content!==undefined&&!isString(input.content))||
          (input.html!==undefined&&!isString(input.html))||
          (input.url!==undefined&&!isString(input.url))||
          (input.platform!==undefined&&!isString(input.platform))) {
          return send(res,400,{error:'project and title strings plus html or content are required'});
        }
        if(!isString(input.html)&&!isString(input.content)) {
          return send(res,400,{error:'Provide a rendered HTML snapshot or selected text content'});
        }
        let sourceUrl:string|undefined;
        if(input.url!==undefined){
          try {
            const parsed=new URL(input.url);
            if((parsed.protocol!=='http:'&&parsed.protocol!=='https:')||parsed.username||parsed.password)throw new Error();
            sourceUrl=parsed.href;
          }catch{return send(res,400,{error:'Only valid HTTP(S) source URLs are accepted'});}
        }
        const rawMetadata=input.metadata&&typeof input.metadata==='object'&&!Array.isArray(input.metadata)
          ?input.metadata as Record<string,unknown>:{};
        const hints:ScrapeHints={
          ...(isString(input.title)?{title:input.title}:{}),
          ...(isString(input.platform)&&input.platform!=='browser-extension'?{platform:input.platform}:{}),
          ...(isString(rawMetadata.canonicalUrl)?{canonicalUrl:rawMetadata.canonicalUrl}:{}),
          ...(isString(rawMetadata.description)?{description:rawMetadata.description}:{}),
          ...(isString(rawMetadata.author)?{author:rawMetadata.author}:{}),
          ...(isString(rawMetadata.publishedAt)?{publishedAt:rawMetadata.publishedAt}:{}),
          ...(isString(rawMetadata.siteName)?{siteName:rawMetadata.siteName}:{}),
          ...(isString(rawMetadata.language)?{language:rawMetadata.language}:{}),
          ...(Array.isArray(rawMetadata.keywords)&&rawMetadata.keywords.every(isString)
            ?{keywords:rawMetadata.keywords}:{}),
        };
        let content=input.content||'';
        let title=input.title;
        let platform=input.platform||'manual';
        let metadata:ScrapeHints={};
        let wordCount=0;
        if(isString(input.html)){
          if(!sourceUrl)return send(res,400,{error:'A source URL is required for HTML page capture'});
          const scraped=await extractReadablePage(input.html,sourceUrl,hints);
          if(scraped.content.length<30){
            return send(res,422,{error:'No readable article or conversation text was found. Try selecting the relevant text and use Capture selection.'});
          }
          content=scraped.content;
          title=scraped.title;
          platform=scraped.platform;
          metadata=scraped.metadata;
          wordCount=scraped.wordCount;
        }else{
          wordCount=(content.match(/\S+/g)||[]).length;
        }
        const captured=store.capture({
          project:input.project,title,content,
          ...(sourceUrl?{url:sourceUrl}:{}),
          platform,
          ...(Object.keys(metadata).length?{metadata}:{}),
        });
        const warnings:string[]=[];
        let embedded=0;
        if(input.remoteNvidia===true){
          try{embedded=await indexNvidia(store,captured.id);}
          catch(e){warnings.push('NVIDIA indexing unavailable: '+(e as Error).message);}
        }
        const coverage=store.embeddingCoverage(captured.id,nvidiaModel());
        return send(res,200,{
          ok:true,...captured,sourceId:captured.id,project:store.getProject(input.project)?.name??input.project,
          projectId:store.getProject(input.project)?.id,embedded,indexedChunks:coverage.total,
          semanticIndex:{provider:'NVIDIA',requested:input.remoteNvidia===true,model:nvidiaModel(),total:coverage.total,embedded:coverage.embedded,
            complete:coverage.total>0&&coverage.total===coverage.embedded},
          warnings,title,url:sourceUrl??null,platform,
          textChars:content.length,wordCount,metadata,
        });
      }
      if(req.method==='GET' && url.pathname==='/api/v1/export/project'){
        const name=url.searchParams.get('project');
        if(!name||!name.trim())return send(res,400,{error:'A project name is required'});
        const markdown=createProjectReadme(store,name);
        return send(res,200,{project:name,markdown,bytes:Buffer.byteLength(markdown)});
      }
      if(req.method==='POST' && url.pathname==='/api/v1/ask'){
        const input=await bodyJSON(req);
        if(!isString(input.project)||!isString(input.question))return send(res,400,{error:'project and question required'});
        const result=await askMemory(store,{
          project:input.project,question:input.question,
          ...(typeof input.budget==='number'?{budget:input.budget}:{}),
          ...(input.remoteNvidia===true?{remoteNvidia:true}:{}),
          ...(input.remoteGroq===true?{remoteGroq:true}:{}),
          ...(input.remoteOpenRouter===true?{remoteOpenRouter:true}:{}),
          ...(input.responseMode==='answer'?{responseMode:'answer' as const}:{}),
          ...(typeof input.requireEvidence==='boolean'?{requireEvidence:input.requireEvidence}:{}),
          ...(input.enhanceHandoff===true?{enhanceHandoff:true}:{}),
        });
        return send(res,200,result);
      }
      return send(res,404,{error:'Unknown method or endpoint'});
    }catch(e){
      const msg=(e as Error).message;
      const clientError=/required|Invalid|must|exceeds|too large|No text|Content|Question|Project|Title/i.test(msg);
      return send(res,clientError?400:500,{error:clientError?msg:'Request failed; see local daemon logs'});
    }
  });
}

export async function startLocalServer(){
  const { LocalStore }=await import('./store.js');
  const store=new LocalStore(databasePath());
  const token=loadToken();
  const port=Number(process.env.SCIMEM_PORT||4318);
  if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('SCIMEM_PORT must be 1024–65535');
  const server=createLocalServer(store,token);
  let closing=false;
  let shutdownTimer:NodeJS.Timeout|undefined;
  const onSigint=()=>shutdown('SIGINT');
  const onSigterm=()=>shutdown('SIGTERM');
  const shutdown=(signal:string)=>{
    if(closing)return;
    closing=true;
    console.log('Stopping SCIMEM local server ('+signal+')…');
    shutdownTimer=setTimeout(()=>{
      console.error('SCIMEM did not close within 5 seconds; forcing shutdown.');
      process.exit(1);
    },5000);
    shutdownTimer.unref();
    server.close(error=>{
      if(error){console.error('Error while closing local server:',error.message);process.exitCode=1;}
    });
  };
  server.on('close',()=>{
    if(shutdownTimer)clearTimeout(shutdownTimer);
    process.removeListener('SIGINT',onSigint);
    process.removeListener('SIGTERM',onSigterm);
    store.close();
    if(closing)console.log('SCIMEM local server stopped.');
  });
  server.on('error',error=>{
    store.close();
    if((error as NodeJS.ErrnoException).code==='EADDRINUSE'){
      console.error('SCIMEM cannot start: port '+port+' is already occupied. If it is an older SCIMEM instance, run: node scripts/local-daemon.mjs restart');
    }else{
      console.error('SCIMEM local server failed:',error.message);
    }
    process.exitCode=1;
  });
  process.once('SIGINT',onSigint);
  process.once('SIGTERM',onSigterm);
  server.listen(port,'127.0.0.1',()=>console.log('Scimem local cockpit: http://127.0.0.1:'+port));
  return server;
}

if(process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]) {
  startLocalServer().catch(e=>{console.error((e as Error).message);process.exitCode=1;});
}
