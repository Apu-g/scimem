import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { collectWorkspace } from './workspace.js';

describe('safe workspace capture', () => {
  it('captures useful project files while excluding secrets, generated directories and binary assets', () => {
    const root = mkdtempSync(join(tmpdir(), 'scimem-workspace-'));
    try {
      mkdirSync(join(root, 'src'), { recursive: true });
      mkdirSync(join(root, 'node_modules', 'dep'), { recursive: true });
      writeFileSync(join(root, 'README.md'), '# Example\nA local-first project memory system.');
      writeFileSync(join(root, 'AGENTS.md'), 'Use strict TypeScript and run tests.');
      writeFileSync(join(root, 'src', 'main.ts'), 'export const answer = 42;');
      writeFileSync(join(root, '.env'), 'API_KEY=do-not-capture');
      writeFileSync(join(root, 'keys.txt'), 'OPENAI_API_KEY=do-not-capture-this-key');
      writeFileSync(join(root, 'access-token.txt'), 'do-not-capture-this-token');
      writeFileSync(join(root, 'mcp.json'), '{"token":"do-not-capture-mcp-token"}');
      writeFileSync(join(root, 'node_modules', 'dep', 'index.js'), 'generated dependency');
      writeFileSync(join(root, 'binary.md'), Buffer.from([0x23, 0x20, 0x00, 0x01]));
      const snapshot = collectWorkspace(root);
      expect(snapshot.files).toContain('README.md');
      expect(snapshot.files).toContain('AGENTS.md');
      expect(snapshot.files).toContain('src/main.ts');
      expect(snapshot.content).toContain('local-first project memory');
      expect(snapshot.content).toContain('export const answer = 42');
      expect(snapshot.content).not.toContain('do-not-capture');
      expect(snapshot.content).not.toContain('do-not-capture-this-key');
      expect(snapshot.content).not.toContain('do-not-capture-mcp-token');
      expect(snapshot.content).not.toContain('generated dependency');
      expect(snapshot.content).not.toContain('binary.md');
      expect(snapshot.skipped).toBeGreaterThanOrEqual(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('enforces per-file, file-count and total snapshot budgets', () => {
    const root = mkdtempSync(join(tmpdir(), 'scimem-workspace-budget-'));
    try {
      for (let i = 0; i < 70; i++) writeFileSync(join(root, 'file-' + i + '.md'), 'Useful project context ' + i);
      writeFileSync(join(root, 'large.md'), 'x'.repeat(60_000));
      const snapshot = collectWorkspace(root);
      expect(snapshot.files.length).toBeLessThanOrEqual(60);
      expect(snapshot.skipped).toBeGreaterThan(0);
      expect(snapshot.content.length).toBeLessThanOrEqual(250_000);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('fails clearly when the supplied workspace does not exist', () => {
    expect(() => collectWorkspace(join(tmpdir(), 'scimem-missing-workspace'))).toThrow(/workspace directory/i);
  });
});
