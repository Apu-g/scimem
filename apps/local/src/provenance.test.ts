import { describe, expect, it } from 'vitest';
import { LocalStore } from './store.js';

describe('source provenance and safe cross-project recovery', () => {
  it('locates saved source by ID even when the selected project is wrong', () => {
    const store = new LocalStore(':memory:');
    try {
      const saved = store.capture({ project: 'this', title: 'Coding session summary', content: 'The project is Scimem, not this.' });
      const located = store.locateSource(saved.id);
      expect(located).toMatchObject({ id: saved.id, project: 'this', title: 'Coding session summary', platform: 'manual' });
      expect(located?.content).toBeUndefined();
      expect(store.locateSource('not-an-id')).toBeNull();
    } finally { store.close(); }
  });
  it('copies an accidentally misfiled record without deleting its original', () => {
    const store = new LocalStore(':memory:');
    try {
      const saved = store.capture({ project: 'this', title: 'Session', content: 'Unique content about project architecture', url: 'https://example.com/session', platform: 'mcp' });
      const copied = store.copySource(saved.id, 'Scimem');
      expect(copied.project).toBe('Scimem');
      expect(copied.id).not.toBe(saved.id);
      expect(store.readSource('this', saved.id)?.content).toContain('Unique content');
      expect(store.readSource('Scimem', copied.id)?.url).toBe('https://example.com/session');
      expect(store.copySource(saved.id, 'Scimem').deduped).toBe(true);
    } finally { store.close(); }
  });
});
