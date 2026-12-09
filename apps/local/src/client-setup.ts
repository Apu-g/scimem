import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync, lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const clientTargets=['opencode','codex','claude'] as const;
export type ClientTarget=typeof clientTargets[number];

export function clientInstallCommands(binary='scimem'):Record<ClientTarget,string[]> {
  return {
    opencode:['opencode','mcp','add','--global','scimem','--',binary,'mcp','--client','opencode'],
    codex:['codex','mcp','add','scimem','--',binary,'mcp','--client','codex'],
    claude:['claude','mcp','add','--scope','user','scimem','--',binary,'mcp','--client','claude'],
  };
}

export function asShellCommand(parts:readonly string[]):string {
  // POSIX display-only shell quoting. Never pass this string to a shell for execution.
  return parts.map(part=>/^[\w./:@+-]+$/.test(part)?part:"'"+part.replaceAll("'","'\\''")+"'").join(' ');
}

type RunResult={status:number|null;stdout?:string|null;stderr?:string|null;error?:Error};
type Runner=(command:string,args:string[])=>RunResult;
const defaultRunner:Runner=(command,args)=>{
  const result=spawnSync(command,args,{encoding:'utf8',timeout:20000,windowsHide:true,maxBuffer:1024*512});
  return {status:result.status,stdout:result.stdout,stderr:result.stderr,...(result.error?{error:result.error}:{})};
};

export function registerClient(target:ClientTarget,binary='scimem',runner:Runner=defaultRunner) {
  const [command,...args]=clientInstallCommands(binary)[target];
  if(!command)throw new Error('Unknown MCP client');
  const result=runner(command,args);
  return {target,command:asShellCommand([command,...args]),ok:result.status===0,
    output:(result.stdout||'').trim(),error:result.error?.message||result.stderr?.trim()||null};
}

export const toolCatalog=[
  ['scimem_connect','Connect one coding client to an existing shared memory dataset'],
  ['scimem_disconnect','Revoke project access for this coding client immediately'],
  ['scimem_connection_status','Show the active dataset or disconnected state'],
  ['scimem_projects','List projects, capture totals and active source counts'],
  ['scimem_project_init','Bind this workspace to a project in the shared SQLite store'],
  ['scimem_capture','Save a note or supplied research passage in project memory'],
  ['scimem_capture_workspace','Safely snapshot supported project source files'],
  ['scimem_search','Keyword-search cited chunks in one project'],
  ['scimem_search_all','Legacy only: scoped coding clients must switch projects to access others'],
  ['scimem_get_context','Build local citation pack from ranked project evidence'],
  ['scimem_answer_saved','Answer exclusively from saved evidence, with citations or verbatim fallback'],
  ['scimem_source_read','Read the full original saved source by ID'],
  ['scimem_source_locate','Find which project contains a particular source ID'],
  ['scimem_source_copy','Copy a source into another project, without deleting the original'],
  ['scimem_trace','List source titles and original URLs in one project'],
  ['scimem_status','Show active session status and connected project source count'],
  ['scimem_provider_status','Show optional AI provider configuration without revealing keys'],
] as const;

/** Install native OpenCode V2 plugin parts, retaining all unrelated OpenCode settings.
 * The plugin handles /scimem locally with toasts; a normal Markdown slash prompt cannot be silent.
 */
export function installOpenCodeNativePlugin(home=homedir()):string {
  const target=join(home,'.config','opencode','plugins','scimem-native');
  const source=fileURLToPath(new URL('../assets/opencode-native/',import.meta.url));
  mkdirSync(target,{recursive:true,mode:0o700});
  for(const filename of ['package.json','index.mjs','tui.mjs']){
    const input=readFileSync(join(source,filename));
    const output=join(target,filename);
    if(existsSync(output)){
      if(!lstatSync(output).isFile())throw new Error('Refusing to overwrite non-file plugin path: '+output);
      const previous=readFileSync(output,'utf8');
      if(filename!=='package.json'&&!previous.includes('SCIMEM_NATIVE_OPENCODE_V1'))
        throw new Error('Existing non-Scimem OpenCode plugin file at '+output);
      if(filename==='package.json'&&!previous.includes('scimem-opencode-native'))
        throw new Error('Existing unrelated OpenCode package file at '+output);
    }
    writeFileSync(output,input,{mode:0o600});
    chmodSync(output,0o600);
  }
  return target;
}

/** Opt-in via scimem connect TARGET: installed skill helps Codex / Claude discover
 * native-model MCP retrieval, without editing the developer's repository.
 */
export function installAgentMemorySkill(target:'codex'|'claude',home=homedir()):string {
  const dir=target==='codex'
    ?join(home,'.agents','skills','scimem-memory')
    :join(home,'.claude','skills','scimem-memory');
  const path=join(dir,'SKILL.md');
  mkdirSync(dir,{recursive:true,mode:0o700});
  if(existsSync(path)){
    if(!lstatSync(path).isFile())throw new Error('Refusing to overwrite non-file skill path');
    const previous=readFileSync(path,'utf8');
    if(!previous.includes('name: scimem-memory'))throw new Error('Existing non-Scimem skill at '+path);
  }
  writeFileSync(path,readFileSync(fileURLToPath(new URL('../assets/agent-memory-skill/SKILL.md',import.meta.url))),{mode:0o600});
  chmodSync(path,0o600);
  return path;
}
