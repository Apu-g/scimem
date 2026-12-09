import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { EvidenceHit } from './compiler.js';
import type { ScrapedPageMetadata } from './scraper.js';

type SqlRow = Record<string, unknown>;
export interface CaptureInput {
  project:string; title:string; content:string; url?:string; platform?:string;
  metadata?:ScrapedPageMetadata;
}
export interface SourceRecord {
  id:string; projectId:string; title:string; url:string|null; urls:string[];
  platform:string; content:string; capturedAt:string; metadata:ScrapedPageMetadata;
}
export interface EmbeddingRecord {chunkId:string; model:string; vector:number[]}
export interface MemoryStore {
  capture(input:CaptureInput):{id:string;deduped:boolean;chunks:number};
  search(project:string,query:string,k?:number):EvidenceHit[];
  trace(project:string):SourceRecord[];
  projects():Array<{id:string;name:string;createdAt:string}>;
  close():void;
}
const CHUNK_SIZE=1000;
/** Suppress low-coverage OR matches: a lone 'camera' must not answer 'global shutter cameras'. */
const MIN_LEXICAL_RELEVANCE=0.36;
/** Semantic top-k without an absolute floor always returns unrelated material. */
const MIN_SEMANTIC_SIMILARITY=0.58;
const MAX_SOURCE_SIZE=500_000;
const STOP_WORDS=new Set([
  'a','an','the','and','or','but','if','then','else','what','which','who','where','when','why','how',
  'did','does','do','is','are','was','were','be','been','being','we','our','you','your','i','me','my',
  'to','of','for','from','in','on','at','by','with','about','into','over','after','before','as','it',
  'this','that','these','those','can','could','would','should','will','may','might','have','has','had',
  'based','according','project','memory','context','saved','source','sources','please','tell','explain',
]);
const RELATED_TERMS:Record<string,string[]> = {
  decide:['decision','decided'], decision:['decide','decided'], decided:['decide','decision'],
  implement:['implementation','implemented'], implementation:['implement','implemented'],
  configure:['configuration','configured'], configuration:['configure','configured'],
  deploy:['deployment','deployed'], deployment:['deploy','deployed'],
  build:['built','building'], built:['build','building'],
  fix:['fixed','repair','repaired'], fixed:['fix','repair'],
  remain:['retain','keep','preserve','maintain'], retain:['remain','keep','preserve'],
  error:['failure','failed'],
  failure:['error','failed'], auth:['authentication','authorization'],
  authenticate:['authentication','authorized'], login:['sign-in','authentication'],
  database:['db','databases'], db:['database'], api:['endpoint','interface'],
  mcp:['model','context','protocol'],
};
function queryGroups(question:string):string[][] {
  const tokens=[...new Set(question.toLocaleLowerCase().match(/[\p{L}\p{N}_-]{2,}/gu)??[])]
    .filter(token=>!STOP_WORDS.has(token)).slice(0,16);
  return tokens.map(token=>[token,...(RELATED_TERMS[token]??[])]);
}
/** Constrained edit distance for title/name variants, never speculative entity substitution.
 * Compare only tokens from titles of sources in the requested project.
 */
function nearNameDistance(a:string,b:string,limit=2):number {
  if(Math.abs(a.length-b.length)>limit)return limit+1;
  let previous=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const current=[i];
    let rowMin=i;
    for(let j=1;j<=b.length;j++){
      const value=Math.min(previous[j]!+1,current[j-1]!+1,
        previous[j-1]!+(a[i-1]===b[j-1]?0:1));
      current.push(value);rowMin=Math.min(rowMin,value);
    }
    if(rowMin>limit)return limit+1;
    previous=current;
  }
  return previous[b.length]!;
}
function wordSet(text:string):Set<string> {
  const words=text.toLocaleLowerCase().match(/[\p{L}\p{N}_-]{2,}/gu)??[];
  // FTS5 splits hyphenated technical phrases (global-shutter, USB-C), so ranking must too.
  return new Set(words.flatMap(word=>word.includes('-')?[word,...word.split('-').filter(part=>part.length>=2)]:[word]));
}
function normalizedWords(text:string):string {
  return (text.toLocaleLowerCase().match(/[\p{L}\p{N}_-]{2,}/gu)??[]).join(' ');
}

function parseMetadata(value:unknown):ScrapedPageMetadata {
  if(typeof value!=='string')return {};
  try {
    const parsed=JSON.parse(value) as unknown;
    return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed as ScrapedPageMetadata:{};
  } catch {return {};}
}

function chunksOf(text:string):string[] {
  const paragraphs=text.split(/\n{2,}/).map(x=>x.trim()).filter(Boolean);
  const result:string[]=[];
  let current='';
  for(const paragraph of paragraphs) {
    if(current.length && current.length+paragraph.length+2>CHUNK_SIZE) {
      result.push(current);
      current='';
    }
    if(paragraph.length>CHUNK_SIZE) {
      for(let start=0;start<paragraph.length;start+=CHUNK_SIZE) result.push(paragraph.slice(start,start+CHUNK_SIZE));
    } else current+=(current?'\n\n':'')+paragraph;
  }
  if(current) result.push(current);
  return result;
}

export class LocalStore implements MemoryStore {
  readonly db:DatabaseSync;
  constructor(dbFile:string) {
    if(dbFile!==':memory:') mkdirSync(dirname(dbFile),{recursive:true,mode:0o700});
    this.db=new DatabaseSync(dbFile);
    this.db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sources (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL, url TEXT, platform TEXT NOT NULL, content TEXT NOT NULL,
        sha256 TEXT NOT NULL, captured_at TEXT NOT NULL, metadata_json TEXT NOT NULL DEFAULT '{}',
        UNIQUE(project_id,sha256)
      );
      CREATE TABLE IF NOT EXISTS chunks (
        id TEXT PRIMARY KEY, source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL, text TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS chunks_by_project ON chunks(project_id);
      CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(chunk_id UNINDEXED, body, tokenize='unicode61');
      CREATE VIRTUAL TABLE IF NOT EXISTS chunks_search USING fts5(chunk_id UNINDEXED, title, body, tokenize='porter unicode61');
      CREATE TABLE IF NOT EXISTS embeddings(
        chunk_id TEXT NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
        model TEXT NOT NULL, dimensions INTEGER NOT NULL, vector BLOB NOT NULL,
        PRIMARY KEY(chunk_id,model)
      );
      CREATE TABLE IF NOT EXISTS links (
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        from_id TEXT NOT NULL, to_id TEXT NOT NULL, relation TEXT NOT NULL,
        PRIMARY KEY(project_id,from_id,to_id,relation)
      );
      CREATE TABLE IF NOT EXISTS queries (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        question TEXT NOT NULL, pack TEXT NOT NULL, created_at TEXT NOT NULL
      );
    `);
    // Additive migration for databases created before source metadata was introduced.
    const sourceColumns=this.db.prepare('PRAGMA table_info(sources)').all() as SqlRow[];
    if(!sourceColumns.some(column=>String(column.name)==='metadata_json')) {
      this.db.exec("ALTER TABLE sources ADD COLUMN metadata_json TEXT NOT NULL DEFAULT '{}'");
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS source_urls (
        source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
        url TEXT NOT NULL, title TEXT NOT NULL, platform TEXT NOT NULL, captured_at TEXT NOT NULL,
        PRIMARY KEY(source_id,url)
      );
      INSERT OR IGNORE INTO source_urls(source_id,url,title,platform,captured_at)
      SELECT id,url,title,platform,captured_at FROM sources WHERE url IS NOT NULL AND url<>'';
    `);
    // Backfill the searchable title+body index for databases created by older releases.
    // The legacy chunks_fts table remains intact until existing installations upgrade.
    this.db.exec(`
      INSERT INTO chunks_search(chunk_id,title,body)
      SELECT c.id,s.title,c.text FROM chunks c JOIN sources s ON s.id=c.source_id
      WHERE NOT EXISTS (SELECT 1 FROM chunks_search idx WHERE idx.chunk_id=c.id);
    `);
  }
  ensureProject(name:string) {
    const trimmed=name.trim();
    if(!trimmed||trimmed.length>120) throw new Error('Project name must be 1–120 characters');
    this.db.prepare('INSERT INTO projects(id,name,created_at) VALUES(?,?,?) ON CONFLICT(name) DO NOTHING')
      .run(randomUUID(),trimmed,new Date().toISOString());
    const row=this.db.prepare('SELECT id,name,created_at FROM projects WHERE name=? COLLATE NOCASE').get(trimmed) as SqlRow;
    return {id:String(row.id),name:String(row.name),createdAt:String(row.created_at)};
  }
  getProject(name:string) {
    const row=this.db.prepare('SELECT id,name,created_at FROM projects WHERE name=? COLLATE NOCASE').get(name.trim()) as SqlRow|undefined;
    return row ? {id:String(row.id),name:String(row.name),createdAt:String(row.created_at)} : null;
  }
  projects() {
    return (this.db.prepare('SELECT id,name,created_at FROM projects ORDER BY created_at DESC').all() as SqlRow[])
      .map(r=>({id:String(r.id),name:String(r.name),createdAt:String(r.created_at)}));
  }
  /** Lightweight project library with actual capture activity, no full source text. */
  projectOverview() {
    const rows=this.db.prepare(`
      SELECT p.id,p.name,p.created_at,COUNT(s.id) AS source_count,
        MAX(s.captured_at) AS last_captured_at,
        COALESCE(SUM(LENGTH(s.content)),0) AS total_characters,
        GROUP_CONCAT(DISTINCT s.platform) AS platforms
      FROM projects p LEFT JOIN sources s ON s.project_id=p.id
      GROUP BY p.id
      ORDER BY MAX(s.captured_at) DESC, p.created_at DESC
    `).all() as SqlRow[];
    return rows.map(row=>({
      id:String(row.id),name:String(row.name),createdAt:String(row.created_at),
      sourceCount:Number(row.source_count),lastCapturedAt:row.last_captured_at===null?null:String(row.last_captured_at),
      totalCharacters:Number(row.total_characters),
      platforms:row.platforms===null?[]:String(row.platforms).split(',').filter(Boolean),
    }));
  }
  capture(input:CaptureInput) {
    const content=input.content?.trim()??'';
    if(!content||content.length>MAX_SOURCE_SIZE) throw new Error('Content must be 1–500,000 characters');
    if(!input.title?.trim()||input.title.length>300) throw new Error('Title must be 1–300 characters');
    const project=this.ensureProject(input.project);
    if(input.url) {
      let parsed:URL;
      try {parsed=new URL(input.url);} catch {throw new Error('Source URL must be a valid HTTP(S) URL');}
      if((parsed.protocol!=='http:'&&parsed.protocol!=='https:')||parsed.username||parsed.password) {
        throw new Error('Source URL must be a valid HTTP(S) URL');
      }
    }
    const metadata=input.metadata??{};
    const metadataJson=JSON.stringify(metadata);
    if(metadataJson.length>12_000)throw new Error('Source metadata exceeds 12,000 characters');
    const hash=createHash('sha256').update(content).digest('hex');
    const existing=this.db.prepare('SELECT id,metadata_json FROM sources WHERE project_id=? AND sha256=?').get(project.id,hash) as SqlRow|undefined;
    if(existing) {
      const existingId=String(existing.id);
      const now=new Date().toISOString();
      if(input.url) this.db.prepare('INSERT OR IGNORE INTO source_urls(source_id,url,title,platform,captured_at) VALUES(?,?,?,?,?)')
        .run(existingId,input.url,input.title.trim(),input.platform?.trim()||'manual',now);
      const previous=parseMetadata(existing.metadata_json);
      const merged={...previous,...Object.fromEntries(Object.entries(metadata).filter(([,value])=>value!==undefined&&value!==null&&value!==''))};
      this.db.prepare('UPDATE sources SET metadata_json=? WHERE id=?').run(JSON.stringify(merged),existingId);
      return {id:existingId,deduped:true,chunks:0};
    }
    const id=randomUUID(), parts=chunksOf(content);
    if(!parts.length) throw new Error('No text to index');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const capturedAt=new Date().toISOString();
      this.db.prepare('INSERT INTO sources (id,project_id,title,url,platform,content,sha256,captured_at,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(id,project.id,input.title.trim(),input.url?.trim()||null,input.platform?.trim()||'manual',content,hash,capturedAt,metadataJson);
      if(input.url) this.db.prepare('INSERT INTO source_urls(source_id,url,title,platform,captured_at) VALUES(?,?,?,?,?)')
        .run(id,input.url,input.title.trim(),input.platform?.trim()||'manual',capturedAt);
      const chunkInsert=this.db.prepare('INSERT INTO chunks (id,source_id,project_id,chunk_index,text) VALUES(?,?,?,?,?)');
      const ftsInsert=this.db.prepare('INSERT INTO chunks_fts(chunk_id,body) VALUES(?,?)');
      const searchInsert=this.db.prepare('INSERT INTO chunks_search(chunk_id,title,body) VALUES(?,?,?)');
      const linkInsert=this.db.prepare('INSERT INTO links(project_id,from_id,to_id,relation) VALUES(?,?,?,?)');
      linkInsert.run(project.id,id,project.id,'belongs_to');
      for(let i=0;i<parts.length;i++){
        const chunkId=randomUUID(),part=parts[i]!;
        chunkInsert.run(chunkId,id,project.id,i,part);
        ftsInsert.run(chunkId,part);
        searchInsert.run(chunkId,input.title.trim(),part);
        linkInsert.run(project.id,chunkId,id,'derived_from');
      }
      this.db.exec('COMMIT');
    } catch(error){this.db.exec('ROLLBACK');throw error;}
    return {id,deduped:false,chunks:parts.length};
  }
  private toHit(row:SqlRow,relevance:number):EvidenceHit {
    return {chunkId:String(row.chunk_id),sourceId:String(row.source_id),
      title:String(row.title),url:row.url===null?null:String(row.url),
      platform:String(row.platform),capturedAt:String(row.captured_at),
      text:String(row.text),relevance };
  }
  /** Search title and body together, then re-rank by term coverage and BM25. */
  private rankedSearch(question:string,k:number,projectName?:string):Array<EvidenceHit & {project?:string}> {
    const groups=queryGroups(question);
    if(!groups.length)return[];
    // Match recognizable name spellings only against existing source titles in the
    // selected dataset. This recovers Rajnikanth -> Rajinikanth without leaking or
    // guessing from unrelated projects or turning broad boilerplate into evidence.
    const selectedProject=projectName?this.getProject(projectName):null;
    if(projectName&&!selectedProject)return[];
    const titleRows=(selectedProject
      ?this.db.prepare('SELECT title FROM sources WHERE project_id=? ORDER BY captured_at DESC LIMIT 500').all(selectedProject.id)
      :this.db.prepare('SELECT title FROM sources ORDER BY captured_at DESC LIMIT 800').all()) as Array<{title:string}>;
    const titleTokens=[...new Set(titleRows.flatMap(row=>
      [...wordSet(row.title)].filter(token=>/^[\p{L}]+$/u.test(token)&&token.length>=7&&token.length<=26)))];
    for(const group of groups){
      const original=group[0]!;
      if(!/^[\p{L}]+$/u.test(original)||original.length<7||original.length>26)continue;
      // Do not fuzz an already exact entity title. This prevents a query for a
      // different exact title from spilling into near-similar people or products.
      if(titleTokens.includes(original))continue;
      const limit=original.length>=12?2:1;
      const aliases=titleTokens
        .filter(token=>nearNameDistance(original,token,limit)<=limit)
        .slice(0,3);
      for(const alias of aliases)if(!group.includes(alias))group.push(alias);
    }
    const terms=[...new Set(groups.flat())].slice(0,40);
    const fts=terms.map(term=>'"'+term.replace(/"/g,'')+'"').join(' OR ');
    const project=selectedProject;
    const rows=(project
      ?this.db.prepare(`
        SELECT c.id as chunk_id,c.source_id,c.chunk_index,c.text,s.title,s.url,s.platform,s.captured_at,
               p.name as project_name,bm25(chunks_search,0.0,3.0,1.0) AS rank
        FROM chunks_search JOIN chunks c ON c.id=chunks_search.chunk_id
        JOIN sources s ON s.id=c.source_id JOIN projects p ON p.id=c.project_id
        WHERE c.project_id=? AND chunks_search MATCH ?
        ORDER BY rank ASC LIMIT ?
      `).all(project.id,fts,Math.max(1,Math.min(160,k*4)))
      :this.db.prepare(`
        SELECT c.id as chunk_id,c.source_id,c.chunk_index,c.text,s.title,s.url,s.platform,s.captured_at,
               p.name as project_name,bm25(chunks_search,0.0,3.0,1.0) AS rank
        FROM chunks_search JOIN chunks c ON c.id=chunks_search.chunk_id
        JOIN sources s ON s.id=c.source_id JOIN projects p ON p.id=c.project_id
        WHERE chunks_search MATCH ?
        ORDER BY rank ASC LIMIT ?
      `).all(fts,Math.max(1,Math.min(240,k*4)))) as SqlRow[];
    if(!rows.length)return[];
    const ranks=rows.map(row=>Number(row.rank)).filter(Number.isFinite);
    const minRank=Math.min(...ranks),maxRank=Math.max(...ranks);
    const phrase=normalizedWords(question);
    const ranked=rows.map(row=>{
      const body=wordSet(String(row.text));
      const title=wordSet(String(row.title));
      const matched=(group:string[],set:Set<string>)=>group.some(term=>set.has(term));
      const bodyCoverage=groups.filter(group=>matched(group,body)).length/groups.length;
      const titleCoverage=groups.filter(group=>matched(group,title)).length/groups.length;
      const allWords=new Set([...body,...title]);
      const coverage=groups.filter(group=>matched(group,allWords)).length/groups.length;
      const phraseBonus=phrase.length>8&&(normalizedWords(String(row.text)).includes(phrase)||normalizedWords(String(row.title)).includes(phrase))?1:0;
      const rank=Number(row.rank);
      const bm25Score=maxRank===minRank?0.5:(maxRank-rank)/(maxRank-minRank);
      const openingBoost=(Number(row.chunk_index)===0&&titleCoverage>=0.9&&
        /\b(?:who|what)\s+(?:is|was|are|were)\b/i.test(question))?0.12:0;
      const relevance=Math.max(0,Math.min(1,bodyCoverage*0.48+titleCoverage*0.22+coverage*0.12+
        phraseBonus*0.08+bm25Score*0.10+openingBoost));
      return {row,relevance};
    }).filter(item=>item.relevance>=MIN_LEXICAL_RELEVANCE)
      .sort((a,b)=>b.relevance-a.relevance||Number(a.row.rank)-Number(b.row.rank));
    // Keep independent sources represented; a single long capture should not crowd out other pages.
    const selected:typeof ranked=[];
    const perSource=new Map<string,number>();
    const used=new Set<string>();
    for(const item of ranked){
      const source=String(item.row.source_id);
      const count=perSource.get(source)??0;
      if(count>=3)continue;
      selected.push(item);used.add(String(item.row.chunk_id));perSource.set(source,count+1);
      if(selected.length>=k)break;
    }
    if(selected.length<k){
      for(const item of ranked){
        const id=String(item.row.chunk_id);
        if(used.has(id))continue;
        selected.push(item);used.add(id);
        if(selected.length>=k)break;
      }
    }
    return selected.map(item=>({...this.toHit(item.row,item.relevance),...(item.row.project_name!==undefined?{project:String(item.row.project_name)}:{})}));
  }
  /** Project-isolated hybrid lexical retrieval with title matching and stemming. */
  search(projectName:string,question:string,k=12):EvidenceHit[] {
    return this.rankedSearch(question,k,projectName).map(hit=>({
      chunkId:hit.chunkId,sourceId:hit.sourceId,title:hit.title,url:hit.url,
      platform:hit.platform,capturedAt:hit.capturedAt,text:hit.text,relevance:hit.relevance,
    }));
  }
  /** Explicit cross-project search for correlating research and coding memory. */
  searchAll(question:string,k=12):Array<EvidenceHit & {project:string}> {
    return this.rankedSearch(question,k).map(hit=>({...hit,project:hit.project??''}));
  }
  trace(projectName:string):SourceRecord[] {
    const project=this.getProject(projectName);
    if(!project) return [];
    const rows=this.db.prepare('SELECT id,project_id,title,url,platform,content,captured_at,metadata_json FROM sources WHERE project_id=? ORDER BY captured_at DESC LIMIT 500')
      .all(project.id) as SqlRow[];
    return rows.map(r=>this.toSourceRecord(r));
  }
  /** All original source texts for explicit full-project export; trace() is preview-limited. */
  exportSources(projectName:string):SourceRecord[]{
    const project=this.getProject(projectName);
    if(!project)throw new Error('Project not found in local Scimem memory');
    const rows=this.db.prepare('SELECT id,project_id,title,url,platform,content,captured_at,metadata_json FROM sources WHERE project_id=? ORDER BY captured_at ASC, id ASC')
      .all(project.id) as SqlRow[];
    return rows.map(row=>this.toSourceRecord(row));
  }
  readSource(projectName:string,sourceId:string):SourceRecord|null {
    const row=this.db.prepare('SELECT s.id,s.project_id,s.title,s.url,s.platform,s.content,s.captured_at,s.metadata_json FROM sources s JOIN projects p ON p.id=s.project_id WHERE p.name=? COLLATE NOCASE AND s.id=?').get(projectName,sourceId) as SqlRow|undefined;
    return row?this.toSourceRecord(row):null;
  }
  /** Locate a source by immutable ID, independent of the UI's selected project. */
  locateSource(sourceId:string) {
    const row=this.db.prepare(`
      SELECT s.id,s.title,s.url,s.platform,s.captured_at,p.id AS project_id,p.name AS project
      FROM sources s JOIN projects p ON p.id=s.project_id WHERE s.id=?
    `).get(sourceId.trim()) as SqlRow|undefined;
    return row ? {
      id:String(row.id), title:String(row.title), url:row.url===null?null:String(row.url),
      platform:String(row.platform), capturedAt:String(row.captured_at),
      project:String(row.project), projectId:String(row.project_id),
    } : null;
  }
  /** Non-destructive recovery: duplicate a misfiled source to the intended project. */
  copySource(sourceId:string,destination:string) {
    const located=this.locateSource(sourceId);
    if(!located) throw new Error('Source ID not found in local memory');
    if(!destination.trim()||destination.trim().length>120)throw new Error('Project must be 1–120 characters');
    const original=this.readSource(located.project,sourceId);
    if(!original) throw new Error('Source ID not found in local memory');
    const saved=this.capture({
      project:destination.trim(),title:original.title,content:original.content,
      ...(original.url?{url:original.url}:{}),
      platform:original.platform,metadata:original.metadata,
    });
    return { ...saved, sourceId:saved.id, project:this.getProject(destination.trim())!.name, originalId:sourceId };
  }
  private toSourceRecord(r:SqlRow):SourceRecord {
    const id=String(r.id);
    const urls=this.db.prepare('SELECT url FROM source_urls WHERE source_id=? ORDER BY captured_at DESC').all(id) as SqlRow[];
    return {
      id,projectId:String(r.project_id),title:String(r.title),url:r.url===null?null:String(r.url),
      urls:urls.map(row=>String(row.url)),platform:String(r.platform),content:String(r.content),
      capturedAt:String(r.captured_at),metadata:parseMetadata(r.metadata_json),
    };
  }
  links(projectName:string) {
    const project=this.getProject(projectName);
    if(!project) return [];
    return this.db.prepare('SELECT from_id,to_id,relation FROM links WHERE project_id=? LIMIT 2000').all(project.id);
  }
  stats() {
    const count=(table:string)=>Number((this.db.prepare('SELECT COUNT(*) AS n FROM '+table).get() as SqlRow).n);
    return {projects:count('projects'),sources:count('sources'),chunks:count('chunks'),embeddings:count('embeddings')};
  }
  putEmbedding(chunkId:string,model:string,vector:number[]) {
    if(!vector.length||vector.length>4096||!vector.every(Number.isFinite)) throw new Error('Invalid embedding');
    const bytes=Buffer.allocUnsafe(vector.length*4);
    vector.forEach((v,i)=>bytes.writeFloatLE(v,i*4));
    this.db.prepare('INSERT OR REPLACE INTO embeddings(chunk_id,model,dimensions,vector) VALUES(?,?,?,?)')
      .run(chunkId,model,vector.length,bytes);
  }
  chunksForSource(sourceId:string) {
    return this.db.prepare('SELECT id,text FROM chunks WHERE source_id=? ORDER BY chunk_index').all(sourceId) as SqlRow[];
  }
  embeddingCoverage(sourceId:string,model:string):{total:number;embedded:number} {
    const row=this.db.prepare(`SELECT COUNT(c.id) AS total, COUNT(e.chunk_id) AS embedded
      FROM chunks c LEFT JOIN embeddings e ON e.chunk_id=c.id AND e.model=?
      WHERE c.source_id=?`).get(model,sourceId) as SqlRow;
    return {total:Number(row.total),embedded:Number(row.embedded)};
  }
  chunksMissingEmbeddings(sourceId:string,model:string) {
    return this.db.prepare(`SELECT c.id,c.text FROM chunks c
      LEFT JOIN embeddings e ON e.chunk_id=c.id AND e.model=?
      WHERE c.source_id=? AND e.chunk_id IS NULL ORDER BY c.chunk_index`).all(model,sourceId) as SqlRow[];
  }
  embeddingsForProject(projectName:string,model:string):EmbeddingRecord[] {
    const project=this.getProject(projectName);if(!project)return[];
    const rows=this.db.prepare(`SELECT e.chunk_id,e.model,e.dimensions,e.vector FROM embeddings e
      JOIN chunks c ON c.id=e.chunk_id WHERE c.project_id=? AND e.model=? LIMIT 5000`).all(project.id,model) as SqlRow[];
    return rows.map(r=>{
      const bytes=Buffer.from(r.vector as Uint8Array),dimensions=Number(r.dimensions);
      return {chunkId:String(r.chunk_id),model:String(r.model),
        vector:Array.from({length:dimensions},(_,i)=>bytes.readFloatLE(i*4))};
    });
  }
  semanticSearch(projectName:string,model:string,query:number[],k=12):EvidenceHit[] {
    const project=this.getProject(projectName);if(!project)return[];
    const vectorRows=this.db.prepare(`SELECT e.chunk_id,e.dimensions,e.vector,c.source_id,c.text,s.title,s.url,s.platform,s.captured_at
      FROM embeddings e JOIN chunks c ON c.id=e.chunk_id JOIN sources s ON s.id=c.source_id
      WHERE c.project_id=? AND e.model=? LIMIT 5000`).all(project.id,model) as SqlRow[];
    const qnorm=Math.hypot(...query);
    if(qnorm===0)return[];
    const scores=vectorRows.flatMap(r=>{
      if(Number(r.dimensions)!==query.length)return[];
      const bytes=Buffer.from(r.vector as Uint8Array);
      let dot=0,norm=0;
      for(let i=0;i<query.length;i++){const val=bytes.readFloatLE(i*4);dot+=val*query[i]!;norm+=val*val;}
      const score=norm===0?0:dot/(Math.sqrt(norm)*qnorm);
      return [{r,score}];
    });
    return scores.filter(item=>item.score>=MIN_SEMANTIC_SIMILARITY)
      .sort((a,b)=>b.score-a.score).slice(0,k).map(v=>this.toHit(v.r,v.score));
  }
  saveQuery(projectName:string,question:string,pack:string) {
    const project=this.getProject(projectName);if(!project)return;
    this.db.prepare('INSERT INTO queries(id,project_id,question,pack,created_at) VALUES(?,?,?,?,?)')
      .run(randomUUID(),project.id,question,pack,new Date().toISOString());
  }
  close(){this.db.close();}
}
