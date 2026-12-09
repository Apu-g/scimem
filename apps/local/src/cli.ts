import { readFileSync, existsSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { LocalStore } from './store.js';
import { askMemory, indexNvidia } from './workflow.js';
import { databasePath, startLocalServer, localHome } from './server.js';
import { ensureLocalBridge, startMcp } from './mcp.js';
import { claimMcpCode, verifyMcpConnection } from './mcp-auth.js';
import { McpPairingManager } from './mcp-pairing.js';
import { McpProjectSession } from './mcp-project-session.js';
import { recallViaMcpTool } from './mcp-preflight.js';
import {bundledExtensionPath,configuredExtensionPath,installUnpackedExtension,refreshUnpackedExtension} from './extension-install.js';
import {homedir} from 'node:os';
import { clientInstallCommands, asShellCommand, registerClient, installOpenCodeNativePlugin, installAgentMemorySkill, clientTargets, toolCatalog, type ClientTarget } from './client-setup.js';

const help=`SCIMEM · local developer memory

  scimem init <project>                     Create and bind a project
  scimem status                             Count local sources / chunks
  scimem --version                          Print installed version
  scimem projects                           List local projects
  scimem capture <file> [--project NAME]    Index a local text / Markdown / code file
  scimem import <files...> [--project NAME] Index multiple text files
  scimem search "query" [--project NAME]   Search cited passages from saved sources
  scimem read <source-id> [--project NAME]  Read the complete saved original
  scimem ask "question" [--project NAME]    Answer only from captured sources by default
  scimem context "question"                 Same pack, suitable for AI handoff
  scimem trace [--project NAME]             Show captured sources and URLs
  scimem serve                              Start the visual cockpit (localhost:4318)
  scimem repl                               Interactive /ask /capture /context /trace
  scimem mcp --client NAME                  Run paired MCP stdio server (server must be running)
  scimem session connect PROJECT --client NAME  Connect a coding agent to existing local memory
  scimem session disconnect --client NAME       Revoke that coding client's project memory access
  scimem session status --client NAME           Show active Scimem project or disconnected
  scimem session recall QUERY --client NAME     Print cited evidence for a native agent model
  scimem pair <client-id>                   Pair another MCP-compatible agent with a dashboard code
  scimem start                              Start the local browser bridge
  scimem dashboard                          Start bridge and show dashboard URL
  scimem extension install [--path FOLDER]  Load/update a stable unpacked Chrome extension folder
  scimem extension update                   Refresh that same folder from the installed release
  scimem extension status                   Show the stable folder path for Chrome
  scimem setup                              Copy-paste MCP setup for OpenCode/Codex/Claude
  scimem connect opencode|codex|claude|all   Pair via dashboard code and register the MCP
  scimem tools                              Explain all MCP tools
  scimem doctor                             Check memory and browser bridge

Optional: --budget 2000, --nvidia (remote embedding opt-in), --ai (remote answer opt-in), --general (requires --ai), --dry-run.
Local data: ~/.scimem/memory.sqlite (override SCIMEM_HOME). Remote providers are optional.
This npm package must be published before npm install -g scimem resolves on the public registry.
`;

function flag(args:string[],name:string) {
  const i=args.indexOf('--'+name);
  if(i<0)return null;
  const value=args[i+1];
  if(!value||value.startsWith('--'))throw new Error('--'+name+' requires a value');
  args.splice(i,2);return value;
}
function toggle(args:string[],name:string){
  const i=args.indexOf('--'+name);
  if(i<0)return false;
  args.splice(i,1);return true;
}
function bindingPath(dir=process.cwd()){
  let current=resolve(dir);
  for(;;) {
    const candidate=join(current,'.scimem','project.json');
    if(existsSync(candidate))return candidate;
    const parent=dirname(current);
    if(parent===current)return null;
    current=parent;
  }
}
function boundProject(){
  const path=bindingPath();if(!path)return null;
  try {const data=JSON.parse(readFileSync(path,'utf8')) as {name?:string};return data.name?.trim()||null;}
  catch{return null;}
}
function tokenize(line:string) {
  const result:string[]=[];
  const regex=/"([^"]*)"|'([^']*)'|(\S+)/g;
  for(const part of line.matchAll(regex)) result.push(part[1]??part[2]??part[3]??'');
  return result;
}

export async function runCLI(rawArgs:string[]){
  const args=[...rawArgs];
  const cmd=(args.shift()||'help').replace(/^\//,'');
  if(cmd==='help'||cmd==='--help'||cmd==='-h') {console.log(help);return;}
  if(cmd==='version'||cmd==='--version'||cmd==='-v'){console.log('0.3.0');return;}
  if(cmd==='mcp'){
    const client=flag(args,'client');
    if(args.length)throw new Error('Usage: scimem mcp --client <client-id>');
    await startMcp(client||undefined);return;
  }
  if(cmd==='session'){
    const operation=args.shift();
    const client=flag(args,'client');
    if(!client||!McpPairingManager.validClient(client))
      throw new Error('Usage: scimem session connect|disconnect|status|recall ... --client <client-id>');
    if(!['connect','disconnect','status','recall'].includes(operation||''))
      throw new Error('Unknown session command. Use connect, disconnect, status or recall');
    // Revocation must remain possible even when the local HTTP bridge is stopped.
    if(operation==='disconnect'){
      if(args.length)throw new Error('disconnect accepts no project arguments');
      console.log(JSON.stringify(new McpProjectSession(localHome(),client).disconnect()));return;
    }
    await verifyMcpConnection(client);
    const store=new LocalStore(databasePath());
    try{
      const session=new McpProjectSession(localHome(),client);
      if(operation==='connect'){
        const target=args.join(' ').trim();
        if(!target)throw new Error('Usage: scimem session connect <existing-project> --client NAME');
        const result=session.connect(store,target);
        console.log(JSON.stringify({...result,message:'Connected to '+result.project+'; search and capture are enabled.'}));return;
      }
      if(operation==='status'){
        if(args.length)throw new Error('status accepts no project arguments');
        console.log(JSON.stringify(session.status(store)));return;
      }
      const fromStdin=toggle(args,'stdin');
      if(fromStdin&&args.length)throw new Error('recall --stdin does not accept positional query arguments');
      let question=args.join(' ').trim();
      if(fromStdin){
        let message='';
        for await(const chunk of stdin){
          message+=String(chunk);
          if(message.length>4000)throw new Error('Recall question is too long');
        }
        question=message.trim();
      }
      if(!question)throw new Error('Usage: scimem session recall <question> --client NAME');
      if(question.length>4_000)throw new Error('Recall question is too long');
      // Call the actual project-scoped Scimem MCP retrieval tool on every turn.
      // No additional LLM request, no visible expanded slash prompt.
      const answer=await recallViaMcpTool(store,client,question,localHome());
      console.log(JSON.stringify(answer));return;
    }finally{store.close();}
  }
  if(cmd==='extension'){
    const action=args.shift()||'status';
    const specified=flag(args,'path');
    if(args.length)throw new Error('Usage: scimem extension install [--path FOLDER] | update | status');
    if(action==='install'){
      const path=specified||join(homedir(),'Scimem Local Extension');
      const result=installUnpackedExtension(bundledExtensionPath(),path,localHome());
      console.log(JSON.stringify(result,null,2));
      console.log('In chrome://extensions use Load unpacked on this folder, or click Reload if already installed.');
      return;
    }
    if(specified)throw new Error('Only extension install accepts --path');
    if(action==='update'){
      const result=refreshUnpackedExtension(bundledExtensionPath(),localHome());
      if(!result)throw new Error('No extension folder configured. Run scimem extension install [--path FOLDER] first.');
      console.log(JSON.stringify(result,null,2));
      return;
    }
    if(action==='status'){
      const path=configuredExtensionPath(localHome());
      console.log(JSON.stringify({installed:Boolean(path),path,help:path?'Run scimem extension update or scimem start to sync new extension releases':'Run scimem extension install to create a stable folder'},null,2));
      return;
    }
    throw new Error('Usage: scimem extension install | update | status');
  }
  if(cmd==='serve'){await startLocalServer();return;}
  if(cmd==='start'||cmd==='dashboard'){
    // Refresh the owned native integration if it was installed during a prior
    // scimem connect opencode. Do not silently install it for other users.
    if(existsSync(join(homedir(),'.config','opencode','plugins','scimem-native','package.json'))){
      try{installOpenCodeNativePlugin();}
      catch(error){console.warn('Scimem OpenCode integration sync skipped: '+(error as Error).message);}
    }
    // A previously user-selected unpacked Chrome directory follows installed Scimem upgrades.
    // Never install into an unrelated location or erase Chrome profile storage.
    try{
      const synced=refreshUnpackedExtension(bundledExtensionPath(),localHome());
      if(synced?.updated)console.log('Updated stable Chrome extension folder: '+synced.path+' (click Reload in chrome://extensions)');
    }catch(error){console.warn('Extension sync skipped: '+(error as Error).message);}
    await ensureLocalBridge();
    const port=process.env.SCIMEM_PORT||'4318';
    try{const r=await fetch('http://127.0.0.1:'+port+'/api/v1/health',{signal:AbortSignal.timeout(2000)});
      if(!r.ok)throw new Error('HTTP '+r.status);
    }catch{throw new Error('SCIMEM browser bridge failed; inspect '+localHome()+'/bridge.log');}
    console.log('Dashboard: http://127.0.0.1:'+port+'/');return;
  }
  if(cmd==='setup'){
    console.log('SCIMEM npm package (after public release): npm install -g scimem');
    console.log('Until then, install the downloaded scimem-0.3.0.tgz tarball with npm install -g <path-to-tgz>.');
    for(const target of clientTargets)console.log(target+': scimem connect '+target);
    console.log('Generate a separate 8-character MCP code in the dashboard; the terminal asks for it.');
    console.log('For any other MCP-capable agent use scimem pair <agent-id> then register scimem mcp --client <agent-id>.');
    console.log('MCP tools require the local Scimem server to be running; run scimem start first.');
    console.log('Then in OpenCode use /scimem connect PROJECT, /scimem status or /scimem disconnect.');
    console.log('In Codex/Claude ask the agent to call scimem_connect(PROJECT), scimem_connection_status or scimem_disconnect.');
    console.log('All clients on this computer share: '+databasePath());return;
  }
  if(cmd==='tools'){
    console.log('MCP tools and their purposes:');
    for(const [name,description] of toolCatalog)console.log('  '+name.padEnd(26)+description);
    return;
  }
  if(cmd==='connect'||cmd==='pair'){
    const selected=args.shift();const dryRun=toggle(args,'dry-run');
    if(args.length||!selected||(!McpPairingManager.validClient(selected)&&selected!=='all')||
      (cmd==='connect'&&selected!=='all'&&!clientTargets.includes(selected as ClientTarget))||
      (cmd==='pair'&&selected==='all')){
      throw new Error('Usage: scimem connect opencode|codex|claude|all OR scimem pair <agent-id>');
    }
    const targets=selected==='all'?[...clientTargets]:[selected];
    let failures=0;
    for(const name of targets){
      const target=name as ClientTarget;
      if(dryRun){
        console.log(cmd==='pair'?'scimem mcp --client '+name:asShellCommand(clientInstallCommands('scimem')[target]));
        continue;
      }
      let health:Response;
      try{health=await fetch('http://127.0.0.1:'+(process.env.SCIMEM_PORT||'4318')+'/api/v1/health',{signal:AbortSignal.timeout(1800)});}
      catch{throw new Error('Start the local Scimem server first: scimem start. Then use a dashboard MCP pairing code.');}
      if(!health.ok)throw new Error('Scimem local server is unavailable. Run scimem start.');
      try{await verifyMcpConnection(name);}
      catch{
        console.log('Open http://127.0.0.1:'+(process.env.SCIMEM_PORT||'4318')+'/ → Connect AI agent → select '+name+' → Generate code.');
        const reader=createInterface({input:stdin,output:stdout});
        try{
          const code=await reader.question('Paste the 8-character MCP pairing code: ');
          await claimMcpCode(name,code);
          console.log('Approved '+name+' using the local dashboard. Credential saved privately on this device.');
        }finally{reader.close();}
      }
      if(cmd==='pair'){
        console.log('Register an MCP stdio server in your agent using: scimem mcp --client '+name);
        continue;
      }
      const result=registerClient(target);
      if(result.ok&&name==='opencode')console.log('Native /scimem TUI command installed at: '+installOpenCodeNativePlugin());
      if(result.ok&&(name==='codex'||name==='claude'))console.log('Scimem memory skill installed at: '+installAgentMemorySkill(name));
      console.log((result.ok?'Connected ':'Not connected ')+name+': '+result.command);
      if(result.output)console.log(result.output);
      if(!result.ok){failures++;console.error(result.error||'AI client is not installed');if(selected!=='all')throw new Error(name+' registration failed');}
    }
    if(failures)throw new Error(failures+' client registration(s) failed.');
    if(!dryRun&&cmd==='connect')console.log('Restart your AI client to load Scimem MCP tools.');
    return;
  }
  if(cmd==='repl'){
    console.log('SCIMEM REPL · /help for commands · /exit to leave');
    const reader=createInterface({input:stdin,output:stdout});
    try{
      for(;;){
        const line=await reader.question('scimem> ');
        if(!line.trim())continue;
        if(['/exit','exit','/quit'].includes(line.trim()))break;
        try{await runCLI(tokenize(line));}catch(e){console.error((e as Error).message);}
      }
    }finally{reader.close();}
    return;
  }
  const projectArg=flag(args,'project');
  const budgetArg=flag(args,'budget');
  const remoteNvidia=toggle(args,'nvidia');
  const general=toggle(args,'general');
  const useAI=toggle(args,'ai');
  if(general&&!useAI)throw new Error('--general requires --ai (explicit remote general guidance).');
  const budget=budgetArg===null?3000:Number(budgetArg);
  if(!Number.isFinite(budget)||budget<120||budget>12000)throw new Error('Budget must be 120–12000');
  const store=new LocalStore(databasePath());
  try {
    if(cmd==='init'){
      const name=args.join(' ').trim();
      const project=store.ensureProject(name);
      const dir=join(process.cwd(),'.scimem');
      mkdirSync(dir,{recursive:true,mode:0o700});
      writeFileSync(join(dir,'project.json'),JSON.stringify({name:project.name,id:project.id},null,2)+'\n',{mode:0o600});
      console.log('Bound '+project.name+' to '+process.cwd());return;
    }
    if(cmd==='status'){console.log(JSON.stringify({...store.stats(),boundProject:boundProject(),database:databasePath()},null,2));return;}
    if(cmd==='doctor'){
      const port=process.env.SCIMEM_PORT||'4318';let bridge=false;
      try{const r=await fetch('http://127.0.0.1:'+port+'/api/v1/health',{signal:AbortSignal.timeout(1200)});bridge=r.ok;}catch{}
      console.log(JSON.stringify({node:process.version,database:databasePath(),boundProject:boundProject(),stats:store.stats(),bridge,bridgeUrl:'http://127.0.0.1:'+port+'/'},null,2));return;
    }
    if(cmd==='projects'){console.log(JSON.stringify(store.projects(),null,2));return;}
    const project=projectArg||boundProject();
    if(!project)throw new Error('No project bound. Run: scimem init <project> or pass --project NAME');
    if(cmd==='capture'||cmd==='import'){
      if(!args[0])throw new Error('Capture requires a local file path');
      const captures=[];
      for(const file of cmd==='import'?args:[args[0]]){
        const path=resolve(file);
        if(!statSync(path).isFile()||statSync(path).size>1_000_000)throw new Error('Capture requires a text file under 1 MB: '+file);
        if(/(^|[\\/])\.env(?:\.|$)|\.(?:pem|key|p12|pfx)$/i.test(path))throw new Error('Refusing to capture a sensitive file: '+file);
        const content=readFileSync(path,'utf8');
        if(content.includes('\u0000')||content.includes('\uFFFD'))throw new Error('File does not appear to be valid UTF-8 text: '+file);
        const captured=store.capture({project,title:basename(file),content,platform:'cli'});
        let embedded=0;
        if(remoteNvidia)embedded=await indexNvidia(store,captured.id);
        captures.push({file,sourceId:captured.id,deduped:captured.deduped,indexedChunks:store.chunksForSource(captured.id).length,embedded});
      }
      console.log(JSON.stringify({project,database:databasePath(),sources:captures},null,2));return;
    }
    if(cmd==='search'){
      const fromStdin=toggle(args,'stdin');
      if(fromStdin&&args.length)throw new Error('recall --stdin does not accept positional query arguments');
      let question=args.join(' ').trim();
      if(fromStdin){
        let message='';
        for await(const chunk of stdin){
          message+=String(chunk);
          if(message.length>4000)throw new Error('Recall question is too long');
        }
        question=message.trim();
      }if(!question)throw new Error('Search query required');
      console.log(JSON.stringify({project,query:question,hits:store.search(project,question,15).map(hit=>({sourceId:hit.sourceId,chunkId:hit.chunkId,title:hit.title,url:hit.url,score:hit.relevance,text:hit.text}))},null,2));return;
    }
    if(cmd==='read'){
      const id=args[0];if(!id)throw new Error('Source ID required');
      const source=store.readSource(project,id);if(!source)throw new Error('Source not found in project '+project);
      console.log(JSON.stringify(source,null,2));return;
    }
    if(cmd==='ask'||cmd==='context'){
      const fromStdin=toggle(args,'stdin');
      if(fromStdin&&args.length)throw new Error('recall --stdin does not accept positional query arguments');
      let question=args.join(' ').trim();
      if(fromStdin){
        let message='';
        for await(const chunk of stdin){
          message+=String(chunk);
          if(message.length>4000)throw new Error('Recall question is too long');
        }
        question=message.trim();
      }
      if(!question)throw new Error('Question required');
      const result=await askMemory(store,{
        project,question,budget,remoteNvidia,
        ...(cmd==='ask'?{responseMode:'answer' as const,requireEvidence:!general,allowRemoteAnswer:useAI}:{}),
      });
      console.log(result.answer?'Answer:\n'+result.answer+'\n\nEvidence:\n'+result.pack.markdown:result.pack.markdown);
      console.log('\nSources: '+result.pack.sources.length+' · Evidence tokens: '+result.pack.compiledTokens+'/'+result.pack.rawTokens+
        ' · Budget: '+result.pack.budget);
      if(result.warnings.length)console.error('Warnings:',result.warnings.join('; '));
      return;
    }
    if(cmd==='trace') {
      for(const source of store.trace(project))console.log(source.capturedAt+'  '+source.title+'  '+(source.url||source.platform)+'  '+source.id);
      return;
    }
    throw new Error('Unknown command: '+cmd+'\n'+help);
  }finally{store.close();}
}

if(process.argv[1]&&process.argv[1].endsWith('/cli.js')) {
  runCLI(process.argv.slice(2)).catch(e=>{console.error((e as Error).message);process.exitCode=1;});
}
