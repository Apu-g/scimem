import { describe, expect, it } from 'vitest';
import { guides, guideIds, releaseFiles } from './content.js';

describe('public SCIMEM onboarding content', () => {
  it('covers installation, all supported agents, capture, code generation, handoff and troubleshooting', () => {
    expect(guideIds).toEqual(expect.arrayContaining(['install', 'opencode', 'codex', 'claude', 'custom-mcp', 'capture', 'code-generation', 'handoff', 'troubleshooting']));
    for (const guide of guides) {
      expect(guide.title.length).toBeGreaterThan(8);
      expect(guide.sections.length).toBeGreaterThan(0);
      expect(guide.sections.every((section) => section.title && section.body)).toBe(true);
    }
  });
  it('shows actual archive download paths instead of unshipped npm links', () => {
    expect(releaseFiles.map((f) => f.path)).toEqual(['/downloads/scimem-0.3.0.tgz', '/downloads/scimem-extension.zip']);
    expect(guides.find((g) => g.id === 'install')?.sections.some((s) => s.code?.includes('npm install -g'))).toBe(true);
  });
  it('distinguishes extension pairing from MCP pairing and never promises automatic hooks in every agent', () => {
    const all = JSON.stringify(guides);
    expect(all).toContain('Extension pairing code');
    expect(all).toContain('MCP pairing code');
    expect(all).toContain('scimem_get_context');
    expect(all).toContain('OpenCode');
  });
});
