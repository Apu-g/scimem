import { describe, it, expect } from 'vitest';
import { compileContext, estimateTokens } from './compiler.js';
import { createHandoffMarkdown } from './handoff.js';

describe('bounded portable Markdown handoff',()=>{
  it('keeps source provenance and a short actionable answer even when verbose model prose exhausts the budget',()=>{
    const sid='ec3ade30-01f5-4e95-ad46-b44080aabbdd';
    const pack=compileContext('How do I test the camera?', [{
      chunkId:'test-chunk',sourceId:sid,title:'Camera wiring note',
      platform:'extension',url:'https://example.org/csi',capturedAt:'2026-11-25T00:00:00.000Z',
      text:'Raspberry Pi camera CSI ribbon note: test with rpicam-hello.',relevance:1,
    }],500);
    const answer='Run `rpicam-hello` to test the camera.\n\n'+('Long repetitive explanation of the same setup. '.repeat(140));
    const output=createHandoffMarkdown({project:'Camera',question:'How do I test the camera?',pack,answer,answerMode:'remote-openrouter'});
    expect(output).toContain('## Source index');
    expect(output).toContain(sid);
    expect(output).toContain('https://example.org/csi');
    expect(output).toContain('## Direct answer');
    expect(output).toContain('rpicam-hello');
    expect(estimateTokens(output)).toBeLessThanOrEqual(500);
  });
  it('makes source provenance higher priority than an oversized AI digest',()=>{
    const sid='aa3ade30-01f5-4e95-ad46-b44080aabbdd';
    const pack=compileContext('Which index should be used?', [{
      chunkId:'c',sourceId:sid,title:'Index choice',url:'https://example.org/fts5',
      platform:'mcp',capturedAt:'2026-11-25T00:00:00.000Z',
      text:'Decision: FTS5 is required for local full-text search.',relevance:1,
    }],500);
    const output=createHandoffMarkdown({project:'Scimem',question:'Which index should be used?',pack,answer:'FTS5 is required [1].',answerMode:'remote-groq',digest:'[1] '+('Other details '.repeat(400))});
    expect(output).toContain(sid);
    expect(output).toContain('FTS5 is required');
    expect(estimateTokens(output)).toBeLessThanOrEqual(500);
  });
});
