import { describe, expect, it } from 'vitest';
import {
  buildRetrievalPlan, inferTaskRules, optimizeContext, parseKnowledgeItems, scoreCandidate,
} from './intelligence.js';

describe('inferTaskRules', () => {
  it.each([
    ['Why did we choose Postgres?', 'decision_why'],
    ['What was the reason for Redis?', 'decision_why'],
    ['Fix the auth exception in apps/web/app/api/ask/route.ts', 'debug'],
    ['The stack trace shows a crash', 'debug'],
    ['What changed this week?', 'status'],
    ['Show current state and recent changes', 'status'],
    ['Design a new project architecture', 'design'],
    ['Refactor the retrieval structure', 'design'],
    ['How do I capture a page?', 'howto'],
    ['Explain how this endpoint works', 'howto'],
    ['The API is failing with a 500 error', 'debug'],
    ['Give me project progress', 'status'],
    ['Which trade-off led to this architecture?', 'design'],
    ['Why was the provider selected?', 'decision_why'],
    ['How can I configure the extension?', 'howto'],
  ] as const)('classifies "%s"', (question, intent) => {
    expect(inferTaskRules({ question }).intent).toBe(intent);
  });

  it('extracts paths, keywords and selected text signals', () => {
    const task = inferTaskRules({
      question: 'Fix auth timeout',
      selectedText: 'apps/web/app/api/ask/route.ts needs retry handling',
      branch: 'feature/context-compiler',
    });
    expect(task.filePaths).toContain('apps/web/app/api/ask/route.ts');
    expect(task.keywords).toContain('timeout');
    expect(task.keywords).toContain('feature/context-compiler');
  });
});

describe('buildRetrievalPlan', () => {
  it('uses historical knowledge and provenance for decision rationale', () => {
    const plan = buildRetrievalPlan(inferTaskRules({ question: 'Why did we choose Postgres?' }));
    expect(plan.steps.some((step) => step.method === 'history')).toBe(true);
    expect(plan.steps.some((step) => step.method === 'provenance')).toBe(true);
  });
  it('uses recent git changes for debugging', () => {
    const plan = buildRetrievalPlan(inferTaskRules({ question: 'Fix the auth bug' }));
    expect(plan.steps.some((step) => step.source === 'events' && step.filters?.source_type === 'git_change')).toBe(true);
  });
  it('keeps the fixed baseline a single hybrid step', () => {
    expect(buildRetrievalPlan(inferTaskRules({ question: 'debug error' }), 'fixed').steps).toEqual([
      { source: 'chunks', method: 'hybrid', k: 12 },
    ]);
  });
});

describe('scoreCandidate', () => {
  it('prefers higher-authority sources at equal relevance and age', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    const git = scoreCandidate({ relevance: 0.8, sourceType: 'git_change', capturedAt: '2025-12-31T00:00:00Z', now });
    const note = scoreCandidate({ relevance: 0.8, sourceType: 'note', capturedAt: '2025-12-31T00:00:00Z', now });
    expect(git.score).toBeGreaterThan(note.score);
  });
  it('decays freshness with age and clamps every score to [0, 1]', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    const fresh = scoreCandidate({ relevance: 0.8, sourceType: 'note', capturedAt: '2026-01-01T00:00:00Z', now });
    const stale = scoreCandidate({ relevance: 0.8, sourceType: 'note', capturedAt: '2025-01-01T00:00:00Z', now });
    expect(fresh.score).toBeGreaterThan(stale.score);
    expect(scoreCandidate({ relevance: 9, sourceType: 'unknown', now }).score).toBeLessThanOrEqual(1);
    expect(scoreCandidate({ relevance: -9, sourceType: 'unknown', now }).score).toBeGreaterThanOrEqual(0);
  });
  it('penalizes unverified research evidence', () => {
    const verified = scoreCandidate({ relevance: 0.8, sourceType: 'research_page', status: 'ACTIVE' });
    const stale = scoreCandidate({ relevance: 0.8, sourceType: 'research_page', status: 'UNVERIFIED' });
    expect(stale.score).toBeLessThan(verified.score);
  });
});

describe('optimizeContext', () => {
  const item = (id: string, text: string, tokens: number, extra: Record<string, unknown> = {}) => ({
    id, text, tokens, relevance: 0.9, authority: 0.8, freshness: 0.9, sourceType: 'note', ...extra,
  }) as {
    id: string; text: string; tokens: number; relevance: number; authority: number; freshness: number;
    sourceType: string; status?: string; conflict?: boolean;
  };

  it('never exceeds budget and is deterministic', () => {
    const values = [
      item('a', 'database uses postgres', 30),
      item('b', 'postgres database choice', 30),
      item('c', 'auth uses bearer tokens', 20),
    ];
    const first = optimizeContext(values, 50);
    const second = optimizeContext(values, 50);
    expect(first.tokens).toBeLessThanOrEqual(50);
    expect(first.selected.map((value) => value.id)).toEqual(second.selected.map((value) => value.id));
  });
  it('excludes superseded and archived items unless history is requested', () => {
    const values = [
      item('old', 'old database decision', 10, { status: 'SUPERSEDED' }),
      item('archived', 'archived endpoint note', 10, { status: 'ARCHIVED' }),
      item('current', 'current architecture', 20),
    ];
    expect(optimizeContext(values, 40).selected.map((value) => value.id)).toEqual(['current']);
    expect(optimizeContext(values, 40, { includeHistory: true }).selected.length).toBe(3);
  });
  it('prioritizes conflicts and respects a strict budget', () => {
    const values = [
      item('ordinary', 'ordinary low priority note', 30, { relevance: 0.2 }),
      item('conflict', 'two conflicting database choices', 20, { conflict: true }),
    ];
    const result = optimizeContext(values, 20);
    expect(result.selected.map((value) => value.id)).toContain('conflict');
    expect(result.tokens).toBeLessThanOrEqual(20);
  });
  it('keeps the disabled optimizer as an unbudgeted top-k baseline', () => {
    const values = [item('a', 'first note', 10), item('b', 'second note', 20)];
    const result = optimizeContext(values, 15, { enabled: false });
    expect(result.selected.map((value) => value.id)).toEqual(['a', 'b']);
    expect(result.tokens).toBe(30);
  });
});

describe('parseKnowledgeItems', () => {
  it('validates shape, normalizes subjects, clamps confidence and ignores malformed entries', () => {
    const items = parseKnowledgeItems(JSON.stringify({ items: [
      { kind: 'decision', statement: 'Use PostgreSQL for application storage.', subject_key: 'Database', confidence: 1.4 },
      { kind: 'unknown', statement: 'invalid kind', subject_key: 'x', confidence: 0.5 },
      { kind: 'fact', statement: 'short', subject_key: 'x', confidence: 0.5 },
      { kind: 'todo', statement: 'Add regression tests for retrieval.', subject_key: ' Test / Plan ', confidence: -1 },
    ] }));
    expect(items).toEqual([
      { kind: 'decision', statement: 'Use PostgreSQL for application storage.', subject_key: 'database', confidence: 1 },
      { kind: 'todo', statement: 'Add regression tests for retrieval.', subject_key: 'test-plan', confidence: 0 },
    ]);
  });
  it('accepts fenced JSON and rejects invalid JSON', () => {
    const fence = String.fromCharCode(96).repeat(3);
    expect(parseKnowledgeItems(fence + 'json\n{"items":[]}\n' + fence)).toEqual([]);
    expect(() => parseKnowledgeItems('not json')).toThrow();
  });
});
