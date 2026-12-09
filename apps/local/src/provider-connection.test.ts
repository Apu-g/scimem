import {afterEach,describe,it,expect,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {getDashboardProviderKey,setProviderKey,testProviderConnection} from './provider-settings.js';

afterEach(()=>vi.unstubAllGlobals());
describe('dashboard key view and connection check',()=>{
  it('reveals only a dashboard-saved key and keeps environment keys out of the reveal API',()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-key-reveal-'));
    try{
      setProviderKey('openrouter','sk-or-v1-owner-specific-secret',home);
      expect(getDashboardProviderKey('openrouter',home)).toBe('sk-or-v1-owner-specific-secret');
      expect(getDashboardProviderKey('groq',home)).toBeNull();
    }finally{rmSync(home,{recursive:true,force:true});}
  });
  it('tests a saved key using the expected provider endpoint and never returns the secret',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-provider-test-'));
    const calls:Array<{url:string;headers:HeadersInit|undefined}>=[];
    vi.stubGlobal('fetch',vi.fn(async(url:string,init:RequestInit)=>{
      calls.push({url,headers:init.headers});
      return {ok:true,status:200};
    }));
    try{
      setProviderKey('openrouter','sk-or-v1-demo-secret-1234567890',home);
      const result=await testProviderConnection('openrouter',home);
      expect(result.connected).toBe(true);
      expect(result).toHaveProperty('testedAt');
      expect(JSON.stringify(result)).not.toContain('sk-or-v1-demo-secret');
      expect(calls[0]?.url).toBe('https://openrouter.ai/api/v1/key');
    }finally{rmSync(home,{recursive:true,force:true});}
  });
});
