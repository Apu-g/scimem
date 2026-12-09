import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import {randomUUID} from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PairingManager } from './pairing.js';

const EXT = 'chrome-extension://' + 'a'.repeat(32);
function withManager(run:(manager:PairingManager, dir:string)=>void) {
  const dir=mkdtempSync(join(tmpdir(),'scimem-pair-'));
  try{run(new PairingManager(dir),dir);}
  finally{rmSync(dir,{recursive:true,force:true});}
}
describe('one-time extension pairing',()=>{
  it('accepts a one-time code only for an extension origin and remembers the credential',()=>withManager((manager,dir)=>{
    const {code}=manager.begin();
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    expect(()=>manager.claim('https://evil.example',code)).toThrow();
    const key=manager.claim(EXT,code);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(manager.authorized(EXT,key)).toBe(true);
    expect(manager.authorized(EXT.replace('a','b'),key)).toBe(false);
    expect(manager.authorized(EXT,'wrong-key')).toBe(false);
    expect(()=>manager.claim(EXT,code)).toThrow(/used|expired|invalid/i);
    expect(new PairingManager(dir).authorized(EXT,key)).toBe(true);
  }));
  it('keeps independent Chrome profiles paired under one extension ID, but replaces a token only within its own installation',()=>withManager((manager,dir)=>{
    const defaultProfile=randomUUID();
    const secondaryProfile=randomUUID();
    const initial=manager.begin().code;
    const first=manager.claim(EXT,initial,defaultProfile);
    const secondary=manager.begin().code;
    const second=manager.claim(EXT,secondary,secondaryProfile);
    expect(manager.authorized(EXT,first,defaultProfile)).toBe(true);
    expect(manager.authorized(EXT,second,secondaryProfile)).toBe(true);
    expect(manager.authorized(EXT,first,secondaryProfile)).toBe(false);
    const replacement=manager.claim(EXT,manager.begin().code,defaultProfile);
    expect(manager.authorized(EXT,first,defaultProfile)).toBe(false);
    expect(manager.authorized(EXT,replacement,defaultProfile)).toBe(true);
    expect(new PairingManager(dir).authorized(EXT,second,secondaryProfile)).toBe(true);
  }));
  it('expires codes and rate limits guesses',()=>withManager(manager=>{
    const {code,expiresAt}=manager.begin();
    expect(expiresAt).toBeGreaterThan(Date.now());
    for(let i=0;i<5;i++) expect(()=>manager.claim(EXT,'INVALID!')).toThrow();
    expect(()=>manager.claim(EXT,code)).toThrow(/attempt|rate|limit/i);
  }));
});