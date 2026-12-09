import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { clientInstallCommands, registerClient } from './client-setup.js';
import { runCLI } from './cli.js';
import { LocalStore } from './store.js';

const initialHome=process.env.SCIMEM_HOME;
afterEach(()=>{vi.restoreAllMocks();if(initialHome===undefined)delete process.env.SCIMEM_HOME;else process.env.SCIMEM_HOME=initialHome;});

describe('developer setup',()=>{
  it('produces copy-pasteable native MCP commands for the supported CLIs',()=>{
    const clients=clientInstallCommands('scimem');
    expect(clients.opencode).toEqual(['opencode','mcp','add','--global','scimem','--','scimem','mcp','--client','opencode']);
    expect(clients.codex).toEqual(['codex','mcp','add','scimem','--','scimem','mcp','--client','codex']);
    expect(clients.claude).toEqual(['claude','mcp','add','--scope','user','scimem','--','scimem','mcp','--client','claude']);
  });
  it('does not run unavailable clients or shell commands',()=>{
    const calls:Array<{command:string;args:string[]} >=[];
    const run=(command:string,args:string[])=>{calls.push({command,args});return {status:0,stdout:'registered',stderr:''};};
    const result=registerClient('codex','scimem',run);
    expect(result.ok).toBe(true);
    expect(calls).toEqual([{command:'codex',args:['mcp','add','scimem','--','scimem','mcp','--client','codex']}]);
  });
});

describe('npm CLI and browser share local project memory',()=>{
  it('can initialize, import from file, search, read, trace and explain tools without a cloud connection',async()=>{
    const dir=mkdtempSync(join(tmpdir(),'scimem-cli-install-'));
    const old=process.cwd();
    process.env.SCIMEM_HOME=join(dir,'memory');
    const logs:string[]=[];
    vi.spyOn(console,'log').mockImplementation((...args)=>logs.push(args.join(' ')));
    try{
      process.chdir(dir);
      writeFileSync('camera.md','# Arkeye\nThe Arkeye imaging pipeline uses an IMX477 rolling-shutter camera to prototype. A global-shutter industrial sensor is preferred for conveyor production.\n');
      await runCLI(['init','arkeye']);
      expect(readFileSync(join(dir,'.scimem','project.json'),'utf8')).toContain('arkeye');
      await runCLI(['capture','camera.md']);
      await runCLI(['search','global','shutter']);
      expect(logs.join('\n')).toMatch(/global-shutter/);
      const store=new LocalStore(join(dir,'memory','memory.sqlite'));
      const id=store.trace('arkeye')[0]!.id;
      store.close();
      await runCLI(['read',id]);
      expect(logs.join('\n')).toContain('IMX477');
      await runCLI(['trace']);
      expect(logs.join('\n')).toContain('camera.md');
      await runCLI(['setup']);
      expect(logs.join('\n')).toContain('scimem connect codex');
      await runCLI(['tools']);
      expect(logs.join('\n')).toContain('scimem_answer_saved');
    }finally{process.chdir(old);rmSync(dir,{recursive:true,force:true});}
  });
});
