import {describe,it,expect} from 'vitest';
import {mkdtempSync,readFileSync,rmSync,existsSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {installOpenCodeNativePlugin,installAgentMemorySkill} from './client-setup.js';

const asset=(filename:string)=>fileURLToPath(new URL('../assets/opencode-native/'+filename,import.meta.url));

function loadPlugin(filename:string,execFile:unknown){
  let source=readFileSync(asset(filename),'utf8');
  source=source.replace(/^import \{Plugin\} from '@opencode\/plugin(?:\/tui)?';?\n/m,'');
  source=source.replace(/^import \{execFile\} from 'node:child_process';?\n/m,'');
  source=source.replace('export default Plugin.define(', 'const result=Plugin.define(');
  return new Function('Plugin','execFile',source+'\nreturn result;')({define:(obj:unknown)=>obj},execFile);
}

describe('Native OpenCode integration (no visible prompt expansion)',()=>{
  it('installs only its own plugin package and protects existing unrelated plugins',()=>{
    const root=mkdtempSync(join(tmpdir(),'scimem-native-'));
    try{
      const location=installOpenCodeNativePlugin(root);
      expect(existsSync(join(location,'tui.mjs'))).toBe(true);
      expect(readFileSync(join(location,'tui.mjs'),'utf8')).toContain('slash:{name:\'scimem\'');
      expect(readFileSync(join(location,'index.mjs'),'utf8')).toContain('ctx.session.hook(\'context\'');
      expect(installOpenCodeNativePlugin(root)).toBe(location);
      writeFileSync(join(location,'tui.mjs'),'unrelated code');
      expect(()=>installOpenCodeNativePlugin(root)).toThrow(/unrelated|non-Scimem/);
    }finally{rmSync(root,{recursive:true,force:true});}
  });
  it('installs opt-in Codex and Claude guidance without replacing existing instructions',()=>{
    const root=mkdtempSync(join(tmpdir(),'scimem-agent-skill-'));
    try{
      const codex=installAgentMemorySkill('codex',root);
      const claude=installAgentMemorySkill('claude',root);
      expect(readFileSync(codex,'utf8')).toContain('scimem_connect');
      expect(readFileSync(claude,'utf8')).toContain('scimem_disconnect');
      expect(installAgentMemorySkill('codex',root)).toBe(codex);
      writeFileSync(claude,'unrelated user skill');
      expect(()=>installAgentMemorySkill('claude',root)).toThrow(/non-Scimem/);
    }finally{rmSync(root,{recursive:true,force:true});}
  });
  it('runs native /scimem connect and disconnect via CLI without submitting a model prompt',async()=>{
    const calls:string[][]=[],toasts:unknown[]=[];
    const plugin=loadPlugin('tui.mjs',(_program:string,args:string[],_opts:unknown,cb:(e:null,out:string,err:string)=>void)=>{
      calls.push(args);
      queueMicrotask(()=>cb(null,args[1]==='connect'?JSON.stringify({connected:true,project:args[2]}):JSON.stringify({connected:false}),''));return {};
    }) as {setup:(ctx:unknown)=>void};
    let registered:{commands:Array<{run:(input:string)=>Promise<void>}>}|undefined;
    plugin.setup({keymap:{layer:(factory:()=>unknown)=>{registered=factory() as typeof registered;}},ui:{toast:{show:(msg:unknown)=>toasts.push(msg)}}});
    const command=registered?.commands[0];expect(command).toBeDefined();
    await command!.run('connect arkeye');
    await command!.run('disconnect');
    expect(calls[0]).toEqual(['session','connect','arkeye','--client','opencode']);
    expect(calls[1]).toEqual(['session','disconnect','--client','opencode']);
    expect(JSON.stringify(toasts)).toContain('Connected to arkeye');
  });
  it('enforces negative grounding when the active project has no relevant captured source',async()=>{
    const hooks=new Map<string,(event:unknown)=>unknown>();
    const plugin=loadPlugin('index.mjs',(_program:string,_args:string[],_opts:unknown,cb:(e:null,out:string,err:string)=>void)=>{
      const child={stdin:{end:()=>{
        queueMicrotask(()=>cb(null,JSON.stringify({connected:true,project:'opencv',
          grounding:{status:'no_relevant_evidence'},sourceCount:0,toolCalled:'scimem_get_context',
          text:'# SCIMEM context pack\nNo matching evidence found in this project.'}),''));
      }}};
      return child;
    }) as {setup:(ctx:unknown)=>Promise<void>};
    await plugin.setup({session:{hook:(name:string,handler:(event:unknown)=>unknown)=>{hooks.set(name,handler);}}});
    const input={sessionID:'no-evidence',prompt:{text:'Explain the unpublished Vortex rocket design'}};
    hooks.get('prompt')!(input);
    const output={sessionID:'no-evidence',system:[] as Array<{type:string;text:string}>};
    await hooks.get('context')!(output);
    expect(input.prompt.text).toBe('Explain the unpublished Vortex rocket design');
    expect(output.system[0]?.text).toContain('no relevant captured evidence');
    expect(output.system[0]?.text).toContain('opencv');
    expect(output.system[0]?.text).toContain('scimem_get_context');
  });
  it('adds cited evidence only to model context, never changing the visible user message',async()=>{
    const hooks=new Map<string,(event:unknown)=>unknown>();
    let received='';
    const plugin=loadPlugin('index.mjs',(_program:string,args:string[],_opts:unknown,cb:(e:null,out:string,err:string)=>void)=>{
      expect(args).toContain('--stdin');
      const child={stdin:{end:(text:string)=>{
        received=text;queueMicrotask(()=>cb(null,JSON.stringify({connected:true,project:'arkeye',
          grounding:{status:'evidence_available'},text:'[1] Hitodama voice app https://example.com/research'}),''));
      }}};
      return child;
    }) as {setup:(ctx:unknown)=>Promise<void>};
    await plugin.setup({session:{hook:(name:string,handler:(event:unknown)=>unknown)=>{hooks.set(name,handler);}}});
    const input={sessionID:'demo',prompt:{text:'What is Hitodama?'}};
    hooks.get('prompt')!(input);
    expect(input.prompt.text).toBe('What is Hitodama?');
    const output={sessionID:'demo',system:[] as Array<{type:string;text:string}>};
    await hooks.get('context')!(output);
    expect(received).toBe('What is Hitodama?');
    expect(output.system[0]?.text).toContain('Hitodama voice app');
    expect(output.system[0]?.text).toContain('arkeye');
    const another={sessionID:'demo',system:[] as Array<{type:string;text:string}>};
    await hooks.get('context')!(another);
    expect(another.system[0]?.text).toContain('Hitodama voice app');
    expect(received).toBe('What is Hitodama?');
    // A new prompt invalidates the evidence cache instead of keeping an old source.
    hooks.get('prompt')!({sessionID:'demo',prompt:{text:'What did we decide next?'}});
    await hooks.get('context')!({sessionID:'demo',system:[]});
    expect(received).toBe('What did we decide next?');
  });
});
