import { describe, expect, it } from 'vitest';
import { compileContext, type EvidenceHit } from './compiler.js';

const hit = (text: string, sourceId = 'source-1'): EvidenceHit => ({
  chunkId: sourceId + ':0', sourceId, title: 'Authentication decisions',
  url: 'https://example.org/design', platform: 'git', capturedAt: '2026-11-20T10:00:00Z',
  text, relevance: 0.9,
});

describe('evidence-preserving context compiler', () => {
  it('preserves negations, versions and identifiers while trimming filler', () => {
    const text = 'Context: We talked about multiple ideas that were not related to authentication.\n\nDecision: Never disable RLS. NODE_ENV=production. Key expires 2026-11-24. Do not log access tokens.';
    const pack = compileContext('What is the RLS authentication decision?', [hit(text)], 300);
    expect(pack.markdown).toContain('Never disable RLS');
    expect(pack.markdown).toContain('NODE_ENV=production');
    expect(pack.markdown).toContain('2026-11-24');
    expect(pack.markdown).toContain('[1]');
    expect(pack.sources[0]?.sourceId).toBe('source-1');
  });
  it('deduplicates repeated evidence and respects a bounded token budget', () => {
    const text = 'Project decision: use SQLite FTS5 for lexical retrieval; retain original source content for provenance.'.repeat(30);
    const pack = compileContext('SQLite retrieval', [hit(text, 'a'), hit(text, 'b')], 220);
    expect(pack.compiledTokens).toBeLessThanOrEqual(220);
    expect(pack.sources.length).toBeLessThanOrEqual(1);
    expect(pack.dropped.length).toBeGreaterThanOrEqual(1);
  });
  it('returns an explicit insufficient-evidence result', () => {
    const pack = compileContext('unknown answer', [], 200);
    expect(pack.markdown).toMatch(/No matching evidence/i);
    expect(pack.sources).toHaveLength(0);
  });
});
