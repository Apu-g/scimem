import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalStore } from './store.js';

function withStore(run: (store: LocalStore) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'scimem-'));
  const store = new LocalStore(join(dir, 'memory.sqlite'));
  try { run(store); } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
}

describe('local SQLite memory store', () => {
  it('stores and retrieves captures without any cloud dependency', () => withStore(store => {
    const a = store.capture({ project: 'Nilo', title: 'Authentication plan', content: 'We must retain RLS and use local project memory. Never publish API secrets.', url: 'https://example.com/plan' });
    expect(a.deduped).toBe(false);
    expect(store.capture({ project: 'Nilo', title: 'Same', content: 'We must retain RLS and use local project memory. Never publish API secrets.' }).deduped).toBe(true);
    expect(store.search('Nilo', 'RLS secrets').some(v => v.sourceId === a.id)).toBe(true);
    expect(store.trace('Nilo')[0]?.url).toBe('https://example.com/plan');
  }));
  it('retains scraped metadata and alternate original URLs when duplicate content is captured', () => withStore(store => {
    const first=store.capture({
      project:'Research',title:'OpenCV article',content:'OpenCV is an open-source computer vision library.',
      url:'https://en.wikipedia.org/wiki/OpenCV',platform:'wikipedia',
      metadata:{canonicalUrl:'https://en.wikipedia.org/wiki/OpenCV',siteName:'Wikipedia',author:'Contributors'},
    });
    const duplicate=store.capture({
      project:'Research',title:'OpenCV mirror',content:'OpenCV is an open-source computer vision library.',
      url:'https://example.org/opencv',platform:'web',metadata:{description:'A mirror of the article'},
    });
    expect(duplicate.deduped).toBe(true);
    const source=store.trace('Research')[0]!;
    expect(source.id).toBe(first.id);
    expect(source.url).toBe('https://en.wikipedia.org/wiki/OpenCV');
    expect(source.urls).toContain('https://en.wikipedia.org/wiki/OpenCV');
    expect(source.urls).toContain('https://example.org/opencv');
    expect(source.metadata.siteName).toBe('Wikipedia');
    expect(source.metadata.description).toBe('A mirror of the article');
    expect(store.readSource('Research', first.id)?.content).toContain('OpenCV is an open-source');
    expect(store.readSource('Other project', first.id)).toBeNull();
  }));
  it('isolates every query by project', () => withStore(store => {
    store.capture({ project: 'A', title: 'Private', content: 'Hidden PIN is 8427.' });
    store.capture({ project: 'B', title: 'Public', content: 'Everything is fine with B.' });
    expect(store.search('B', '8427')).toHaveLength(0);
    expect(store.trace('B')).toHaveLength(1);
  }));
  it('ranks matching decisions above broad keyword noise and understands related word forms', () => withStore(store => {
    store.capture({
      project: 'Nilo', title: 'General local storage overview',
      content: ('The local database stores application rows and database records for later use. ').repeat(18),
    });
    const decision = store.capture({
      project: 'Nilo', title: 'Database architecture decision',
      content: 'Decision: Keep SQLite as the local memory store. Never move project evidence into the cloud.',
    });
    const hits = store.search('Nilo', 'What did we decide about local database architecture?', 10);
    expect(hits[0]?.sourceId).toBe(decision.id);
    expect(hits[0]?.relevance).toBeGreaterThan(hits[1]?.relevance ?? 0);
  }));
  it('backfills the title-aware index when an older SQLite database is reopened', () => {
    const dir=mkdtempSync(join(tmpdir(),'scimem-index-migration-'));
    const path=join(dir,'memory.sqlite');
    const first=new LocalStore(path);
    first.capture({project:'Research',title:'Architecture implementation decision',content:'We chose SQLite for local evidence storage.'});
    first.close();
    const legacy=new DatabaseSync(path);
    legacy.exec('DROP TABLE chunks_search');
    legacy.close();
    const reopened=new LocalStore(path);
    try {
      const hits=reopened.search('Research','What was the architecture implementation decision?',10);
      expect(hits[0]?.title).toBe('Architecture implementation decision');
      expect(hits[0]?.text).toContain('SQLite');
    } finally {reopened.close();rmSync(dir,{recursive:true,force:true});}
  });
  it('retrieves a newly captured Wikipedia biography despite the common Rajnikanth spelling',()=>withStore(store=>{
    const irrelevant=store.capture({project:'opencv',title:'Arkeye application',content:
      'A project about real-time inventory, app monitors and APIs.'});
    const wikipedia=store.capture({project:'opencv',title:'Rajinikanth',
      url:'https://en.wikipedia.org/wiki/Rajinikanth',
      content:'Rajinikanth was born as Shivaji Rao Gaikwad on 12 December 1950. He is an Indian actor known for Tamil cinema.\n\n'+
        'Rajinikanth film career and worldwide reputation. '.repeat(120)});
    const query='who is rajnikanth based on our project';
    const hits=store.search('opencv',query,8);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.sourceId).toBe(wikipedia.id);
    expect(hits[0]?.title).toBe('Rajinikanth');
    expect(hits[0]?.text).toContain('Shivaji Rao Gaikwad');
    expect(hits.some(hit=>hit.sourceId===irrelevant.id)).toBe(false);
    expect(store.search('arkeye',query)).toEqual([]);
  }));
  it('does not match vaguely similar unrelated entity names when the exact person is missing',()=>withStore(store=>{
    store.capture({project:'Research',title:'Rajendra Kumar',content:'Notes about a different film actor.'});
    store.capture({project:'Research',title:'Arkeye project',content:'The current project uses cameras and tools.'});
    expect(store.search('Research','who is rajnikanth in our project')).toEqual([]);
  }));
  it('returns no matches for a query containing only stop words', () => withStore(store => {
    store.capture({ project: 'Nilo', title: 'Project notes', content: 'Project notes are stored locally.' });
    expect(store.search('Nilo', 'what did we about the and for')).toHaveLength(0);
  }));
  it('can explicitly search across projects while preserving project provenance', () => withStore(store => {
    store.capture({ project: 'Browser Research', title: 'Vector database article', content: 'A vector database indexes embeddings for semantic retrieval.' });
    store.capture({ project: 'Nilo', title: 'Implementation note', content: 'The vector database is used for semantic retrieval in Nilo.' });
    const hits = store.searchAll('vector database semantic retrieval', 10);
    expect(hits).toHaveLength(2);
    expect(hits.map(hit => hit.project)).toContain('Browser Research');
    expect(hits.map(hit => hit.project)).toContain('Nilo');
    expect(hits.every(hit => hit.sourceId && hit.title && hit.text)).toBe(true);
  }));
  it('handles punctuation as literal search terms instead of FTS syntax', () => withStore(store => {
    store.capture({ project: 'A', title: 'Model', content: 'Use nvidia/nemotron-3-embed-1b at dimension 2048.' });
    expect(() => store.search('A', 'nvidia/nemotron-3-embed-1b OR @')).not.toThrow();
    expect(store.search('A', 'nemotron')).toHaveLength(1);
  }));
  it('does not send or persist embeddings without explicit opt-in', () => withStore(store => {
    const capture = store.capture({ project: 'A', title: 'Offline', content: 'Offline source remains on disk.' });
    expect(store.embeddingsForProject('A', 'nvidia/model')).toHaveLength(0);
    expect(capture.chunks).toBeGreaterThan(0);
  }));
  it('stores model-versioned vectors and scopes similarity retrieval', () => withStore(store => {
    const source=store.capture({project:'A',title:'Vectors',content:'Embedding test content.'});
    const chunk=store.chunksForSource(source.id)[0]!;
    store.putEmbedding(String(chunk.id),'test-model',[0,1,0,0]);
    expect(store.embeddingsForProject('A','test-model')[0]?.vector).toEqual([0,1,0,0]);
    expect(store.semanticSearch('A','test-model',[0,1,0,0])[0]?.sourceId).toBe(source.id);
    expect(store.semanticSearch('B','test-model',[0,1,0,0])).toHaveLength(0);
    expect(store.semanticSearch('A','other-model',[0,1,0,0])).toHaveLength(0);
  }));
});
