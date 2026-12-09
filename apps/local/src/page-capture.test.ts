import {describe,it,expect} from 'vitest';
import {parseHTML} from 'linkedom';
import {extractLocalPage} from '../../extension/utils/pageCapture.js';
import {buildLocalCapturePayload} from '../../extension/utils/localPayload.js';
import {extractReadablePage} from './scraper.js';
import {LocalStore} from './store.js';

describe('capture the complete rendered page',()=>{
 it('keeps a late-page appendix searchable through the same local MCP database',async()=>{
   const {window}=parseHTML('<html><head><title>Camera manual</title></head><body><main><article><h2>Intro</h2><p>'+('Connect the CSI cable. '.repeat(20))+'</p></article><section><h2>Important last chapter</h2><p>'+('NEBULA-INDEX-MARKER: use rpicam-still for a final image. '.repeat(9))+'</p></section></main></body></html>');
   Object.defineProperty(window,'location',{value:{href:'https://example.org/camera',hostname:'example.org'},configurable:true});
   Object.defineProperty(globalThis,'window',{value:window,configurable:true});
   Object.defineProperty(globalThis,'document',{value:window.document,configurable:true});
   const captured=await extractLocalPage();
   const payload=buildLocalCapturePayload(captured,false,'CAM-TEST');
   const parsed=await extractReadablePage(payload.html!,payload.url,{title:payload.title});
   const store=new LocalStore(':memory:');
   try{
     const saved=store.capture({project:'CAM-TEST',title:parsed.title,content:parsed.content,url:payload.url});
     expect(store.readSource('CAM-TEST',saved.id)?.content).toContain('NEBULA-INDEX-MARKER');
     expect(store.search('CAM-TEST','NEBULA-INDEX-MARKER',10).some(hit=>hit.sourceId===saved.id)).toBe(true);
   }finally{store.close();}
 });
 it('preserves separate content regions, tables and code instead of only the first article',async()=>{
  const {window}=parseHTML('<html><head><title>Engineering guide</title></head><body><nav>Ignore global nav</nav><main><article><h1>Part one</h1><p>Camera cable step ALPHA-CHUNK.</p></article><article><h2>Part two</h2><p>Camera configuration BRAVO-CHUNK.</p></article><section><h2>Appendix</h2><pre>rpicam-hello --list-cameras</pre></section></main><aside>Ignore side bar</aside><form><input value="VERY_PRIVATE_INPUT" /></form></body></html>');
  Object.defineProperty(window,'location',{value:{href:'https://example.org/research',hostname:'example.org'},configurable:true});
  Object.defineProperty(globalThis,'window',{value:window,configurable:true});
  Object.defineProperty(globalThis,'document',{value:window.document,configurable:true});
  const result=await extractLocalPage();
  expect(result.html).toContain('ALPHA-CHUNK');
  expect(result.html).toContain('BRAVO-CHUNK');
  expect(result.html).toContain('rpicam-hello --list-cameras');
  expect(result.html).not.toContain('VERY_PRIVATE_INPUT');
  expect(result.html).not.toContain('Ignore side bar');
  expect(result.html).not.toContain('Ignore global nav');
 });
 it('handles bulky page markup without silently slicing the last section',async()=>{
  const huge='data-irrelevant="'+'x'.repeat(800_000)+'"';
  const {window}=parseHTML('<html><head><title>Large page</title></head><body><main><article '+huge+'><p>First important paragraph. '+('Camera explained. '.repeat(20))+'</p></article><section><h2>Last chapter</h2><p>TAIL-MARKER-FOR-SEARCH '+('Take a final photo. '.repeat(30))+'</p></section></main></body></html>');
  Object.defineProperty(window,'location',{value:{href:'https://example.org/research',hostname:'example.org'},configurable:true});
  Object.defineProperty(globalThis,'window',{value:window,configurable:true});
  Object.defineProperty(globalThis,'document',{value:window.document,configurable:true});
  const result=await extractLocalPage();
  expect(result.html||result.content).toContain('TAIL-MARKER-FOR-SEARCH');
 });
});
