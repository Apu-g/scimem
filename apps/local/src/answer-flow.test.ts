import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalStore } from './store.js';
import { askMemory } from './workflow.js';

const oldHome=process.env.SCIMEM_HOME;
const oldRouter=process.env.OPENROUTER_API_KEY;
const oldGroq=process.env.GROQ_API_KEY;
afterEach(()=>{
 vi.unstubAllGlobals();
 if(oldHome===undefined)delete process.env.SCIMEM_HOME;else process.env.SCIMEM_HOME=oldHome;
 if(oldRouter===undefined)delete process.env.OPENROUTER_API_KEY;else process.env.OPENROUTER_API_KEY=oldRouter;
 if(oldGroq===undefined)delete process.env.GROQ_API_KEY;else process.env.GROQ_API_KEY=oldGroq;
});

describe('answer-first Scimem Ask and contextual handoff',()=>{
 it('refuses to invent a saved-source answer when source-only mode has no matching evidence',async()=>{
  const home=mkdtempSync(join(tmpdir(),'scimem-grounded-'));
  process.env.SCIMEM_HOME=home;
  process.env.OPENROUTER_API_KEY='test-router-012345678901';
  const remote=vi.fn();
  vi.stubGlobal('fetch',remote);
  const store=new LocalStore(':memory:');
  try {
   const result=await askMemory(store,{project:'QA',question:'What was the camera system decision?',budget:900,responseMode:'answer',requireEvidence:true});
   expect(result.answer).toBeNull();
   expect(result.warnings.join(' ')).toMatch(/No matching saved sources/i);
   expect(remote).not.toHaveBeenCalled();
  }finally{store.close();rmSync(home,{recursive:true,force:true});}
 });
 it('answers a general command request even when saved project has no related source',async()=>{
  const home=mkdtempSync(join(tmpdir(),'scimem-ai-mode-'));
  process.env.SCIMEM_HOME=home;
  process.env.OPENROUTER_API_KEY='test-router-012345678901';
  const store=new LocalStore(':memory:');
  const calls:Array<{url:string;body:Record<string,unknown>}>=[];
  vi.stubGlobal('fetch',vi.fn(async(url:string,options:RequestInit)=>{
   calls.push({url,body:JSON.parse(String(options.body)) as Record<string,unknown>});
   return {ok:true,json:async()=>({choices:[{message:{content:'To test a connected Raspberry Pi camera, run \`rpicam-hello\`. On older Raspberry Pi OS, try \`libcamera-hello\`.'}}]})};
  }));
  try {
   const result=await askMemory(store,{project:'Scimem',question:'how to connect rpi cam give command',budget:800,responseMode:'answer',requireEvidence:false});
   expect(result.answer).toContain('rpicam-hello');
   expect(result.answerMode).toBe('remote-openrouter');
   expect(result.pack.sources).toHaveLength(0);
   expect(result.handoffMarkdown).toContain('rpicam-hello');
   expect(result.handoffMarkdown).toContain('General guidance');
   expect(calls.some(c=>c.url.includes('openrouter.ai'))).toBe(true);
  }finally{store.close();rmSync(home,{recursive:true,force:true});}
 });
 it('uses a configured Groq answer provider when OpenRouter is absent',async()=>{
  const home=mkdtempSync(join(tmpdir(),'scimem-groq-mode-'));
  process.env.SCIMEM_HOME=home;
  delete process.env.OPENROUTER_API_KEY;
  process.env.GROQ_API_KEY='test-groq-012345678901';
  const store=new LocalStore(':memory:');
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({choices:[{message:{content:'Run \`rpicam-still -o test.jpg\`.'}}]})})));
  try{
   const result=await askMemory(store,{project:'Scimem',question:'give pi camera still command',responseMode:'answer',requireEvidence:false,budget:700});
   expect(result.answerMode).toBe('remote-groq');
   expect(result.answer).toContain('rpicam-still');
  }finally{store.close();rmSync(home,{recursive:true,force:true});}
 });
 it('preserves cited source identity in processed Markdown and never treats a generic question as proof',async()=>{
  const home=mkdtempSync(join(tmpdir(),'scimem-pack-mode-'));
  process.env.SCIMEM_HOME=home;
  delete process.env.OPENROUTER_API_KEY;delete process.env.GROQ_API_KEY;
  const store=new LocalStore(':memory:');
  try{
   const saved=store.capture({project:'Rpi',title:'Pi camera hardware notes',content:'Our Raspberry Pi 3 project uses a CSI camera and camera cable. Use libcamera-still when supported.',url:'https://example.org/camera'});
   const result=await askMemory(store,{project:'Rpi',question:'How was the Pi camera connected?',budget:900,responseMode:'answer'});
   expect(result.answerMode).toBe('local-excerpts');
   expect(result.answer).toContain('CSI camera');
   expect(result.handoffMarkdown).toContain(saved.id);
   expect(result.handoffMarkdown).toContain('https://example.org/camera');
   expect(result.handoffMarkdown).toContain('Pi camera hardware notes');
  }finally{store.close();rmSync(home,{recursive:true,force:true});}
 });
 it('uses saved providers for direct answer and source-cited context condensation',async()=>{
  const home=mkdtempSync(join(tmpdir(),'scimem-ai-context-'));
  process.env.SCIMEM_HOME=home;
  process.env.OPENROUTER_API_KEY='test-router-012345678901';
  process.env.GROQ_API_KEY='test-groq-012345678901';
  const calls:string[]=[];
  vi.stubGlobal('fetch',vi.fn(async(url:string,options:RequestInit)=>{
    const body=JSON.parse(String(options.body)) as {messages:Array<{content:string}>};
    calls.push(url);
    const digest=body.messages[0]?.content.includes('Compress the given cited');
    return {ok:true,json:async()=>({choices:[{message:{content:digest?'[1] The CSI camera uses a flat ribbon cable; keep the note about supported OS versions.':'Connect the CSI ribbon to the camera connector [1].'}}]})};
  }));
  const store=new LocalStore(':memory:');
  try{
    const saved=store.capture({project:'Rpi',title:'Pi 3 camera steps',content:'Use the CSI ribbon to connect the camera to the Raspberry Pi 3. Camera commands vary by OS version.',url:'https://example.org/pi-camera'});
    const result=await askMemory(store,{project:'Rpi',question:'How is the Pi camera attached?',budget:2000,responseMode:'answer',enhanceHandoff:true});
    expect(result.answerMode).toBe('remote-openrouter');
    expect(result.handoff.digestProvider).toBe('groq');
    expect(result.handoffMarkdown).toContain('Condensed project knowledge');
    expect(result.handoffMarkdown).toContain(saved.id);
    expect(result.handoffMarkdown).toContain('https://example.org/pi-camera');
    expect(calls.some(url=>url.includes('groq.com'))).toBe(true);
    expect(calls.some(url=>url.includes('openrouter.ai'))).toBe(true);
  }finally{store.close();rmSync(home,{recursive:true,force:true});}
 });
});