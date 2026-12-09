import { compileContext, type EvidenceHit } from './compiler.js';
import { embedWithNvidia, nvidiaModel, planWithGroq, synthesizeWithOpenRouter, answerQuestion, verifyGroundedAnswer, compressEvidenceWithAI, type AnswerProvider } from './ai.js';
import { providerStatuses } from './provider-settings.js';
import { createHandoffMarkdown } from './handoff.js';
import type { LocalStore } from './store.js';

/** Explicitly index one captured source with NVIDIA; batches respect the provider's 16-input limit. */
export async function indexNvidia(store:LocalStore,sourceId:string):Promise<number> {
  const chunks=store.chunksMissingEmbeddings(sourceId,nvidiaModel());
  if(!chunks.length)return 0;
  let indexed=0;
  for(let offset=0;offset<chunks.length;offset+=16) {
    const batch=chunks.slice(offset,offset+16);
    const result=await embedWithNvidia(batch.map(chunk=>String(chunk.text)),'passage');
    result.vectors.forEach((vector,index)=>{
      store.putEmbedding(String(batch[index]!.id),result.model,vector);
      indexed++;
    });
  }
  return indexed;
}

export interface AskOptions {
  project:string;
  question:string;
  budget?:number;
  /** Explicitly sends the query to NVIDIA when this project already has vectors. */
  remoteNvidia?:boolean;
  /** Explicitly sends only the question to Groq to generate keyword variants. */
  remoteGroq?:boolean;
  /** Explicitly sends the cited, redacted evidence pack to OpenRouter. */
  remoteOpenRouter?:boolean;
  /** The dashboard and extension opt into answer generation when the user presses Ask. */
  responseMode?:'answer'|'evidence';
  /** CLI can use local extractive answers without sending the question or sources to any AI provider. */
  allowRemoteAnswer?:boolean;
  /** Refuse general-model answers when the selected project has no relevant saved evidence. */
  requireEvidence?:boolean;
  /** AI-assisted, citation-preserving handoff summary (default: extractive). */
  enhanceHandoff?:boolean;
  /** MCP tool responses remain compact; full transcripts belong in downloaded/dragged handoffs. */
  includeFullSources?:boolean;
}

/** A safe answer fallback: quoted source text, never model-generated substitutions. */
function extractiveAnswer(context:string):string|null {
  const start=context.search(/^\[1\] /m);
  if(start<0)return null;
  const first=context.slice(start).split(/\n(?=\[\d+\] )/)[0]?.trim();
  return first?'No verified AI synthesis was available. Here is the relevant captured source verbatim:\n\n'+first:null;
}

function reciprocalRankFusion(lists:EvidenceHit[][]):EvidenceHit[] {
  const merged=new Map<string,{hit:EvidenceHit;score:number;quality:number}>();
  for(const list of lists) {
    list.forEach((hit,index)=>{
      const current=merged.get(hit.chunkId);
      const score=1/(60+index+1);
      if(current){
        current.score+=score;
        if(hit.relevance>current.quality){current.hit=hit;current.quality=hit.relevance;}
      }
      else merged.set(hit.chunkId,{hit,score,quality:hit.relevance});
    });
  }
  return [...merged.values()]
    .map(item=>({...item,combined:0.7*item.quality+0.3*Math.min(1,item.score*61/Math.max(1,lists.length))}))
    .sort((a,b)=>b.combined-a.combined)
    .map(({hit,combined})=>({...hit,relevance:combined}));
}

/**
 * SCIMEM retrieves and compresses evidence; the connected AI client owns answer
 * synthesis. Remote semantic search is an explicit opt-in, never an answer API.
 */
export async function askMemory(store:LocalStore,opts:AskOptions) {
  const question=opts.question.trim();
  if(!question||question.length>4000) throw new Error('Question must be 1–4000 characters');
  const warnings:string[]=[];
  // Source-only is the default for answers; general assistance requires explicit opt-out.
  const evidenceOnly=opts.requireEvidence!==false;
  const lexical=store.search(opts.project,question,40);
  const retrievalLists:EvidenceHit[][]=[lexical];
  const plannedQueries:string[]=[];
  const configured=(opts.responseMode==='answer'||opts.enhanceHandoff)?providerStatuses():null;
  if(opts.remoteGroq){
    try{
      plannedQueries.push(...await planWithGroq(question));
      for(const suggestion of plannedQueries)retrievalLists.push(store.search(opts.project,suggestion,25));
    }catch(error){warnings.push('Groq planning unavailable; local search retained: '+(error as Error).message);}
  }
  let semanticHits=0;

  if(opts.remoteNvidia || (opts.responseMode==='answer' && opts.allowRemoteAnswer!==false && configured?.nvidia.configured)) {
    const vectors=store.embeddingsForProject(opts.project,nvidiaModel());
    if(!vectors.length) {
      if(opts.remoteNvidia)warnings.push('No NVIDIA vectors in this project. Capture sources with NVIDIA embeddings first.');
    } else {
      try {
        const vector=(await embedWithNvidia([question],'query')).vectors[0]!;
        const semantic=store.semanticSearch(opts.project,nvidiaModel(),vector,40);
        retrievalLists.push(semantic);
        semanticHits=semantic.length;
      } catch(error) {
        warnings.push('NVIDIA semantic search unavailable; lexical retrieval was retained: '+(error as Error).message);
      }
    }
  }

  const evidence=reciprocalRankFusion(retrievalLists);
  const pack=compileContext(question,evidence,opts.budget??3000);
  store.saveQuery(opts.project,question,pack.markdown);
  let answer:string|null=null;
  let answerMode:'host-model'|'remote-openrouter'|'remote-groq'|'local-excerpts'='host-model';
  if(opts.responseMode==='answer' && evidenceOnly && !pack.sources.length){
    warnings.push('No matching saved sources in this project. Capture the relevant page or disable Saved sources only.');
  }else if(opts.responseMode==='answer'){
    const available:AnswerProvider[]=opts.allowRemoteAnswer===false?[]:[
      ...(configured?.openrouter.configured?['openrouter' as const]:[]),
      ...(configured?.groq.configured?['groq' as const]:[]),
    ];
    if(!available.length&&opts.allowRemoteAnswer!==false) warnings.push('No answer model configured. Add a Groq or OpenRouter API key in AI providers.');
    for(const provider of available) {
      try{
        const candidate=await answerQuestion(provider,question,pack.sources.length?pack.markdown:null,{groundedOnly:evidenceOnly});
        if(evidenceOnly)verifyGroundedAnswer(candidate,question,pack.markdown,pack.sources.length);
        answer=candidate;
        answerMode=provider==='groq'?'remote-groq':'remote-openrouter';
        break;
      }catch(error){warnings.push(provider+' answer failed: '+(error as Error).message);}
    }
  }else if(opts.remoteOpenRouter){
    if(!pack.sources.length)warnings.push('Remote answer was skipped because no cited evidence was found.');
    else{
      try{
        const candidate=await synthesizeWithOpenRouter(question,pack.markdown);
        verifyGroundedAnswer(candidate,question,pack.markdown,pack.sources.length);
        answer=candidate;answerMode='remote-openrouter';
      }
      catch(error){warnings.push('OpenRouter synthesis unavailable; citation pack retained: '+(error as Error).message);}
    }
  }
  if(opts.responseMode==='answer'&&evidenceOnly&&!answer&&pack.sources.length){
    answer=extractiveAnswer(pack.markdown);
    if(answer)answerMode='local-excerpts';
  }
  let digest:string|null=null;
  let digestProvider:string|null=null;
  if(opts.enhanceHandoff && pack.sources.length){
    const summarizers:AnswerProvider[]=[
      ...(configured?.groq.configured?['groq' as const]:[]),
      ...(configured?.openrouter.configured?['openrouter' as const]:[]),
    ];
    for(const provider of summarizers){
      try{
        const summary=await compressEvidenceWithAI(provider,question,pack.markdown,Math.min(600,(opts.budget??3000)*.35));
        const referenced=[...summary.matchAll(/\[(\d+)\]/g)].map(m=>Number(m[1]));
        if(!referenced.length||referenced.some(n=>n<1||n>pack.sources.length))throw new Error('Summary did not retain valid source citations');
        verifyGroundedAnswer(summary,question,pack.markdown,pack.sources.length);
        digest=summary;digestProvider=provider;break;
      }catch(error){warnings.push(provider+' context compression unavailable: '+(error as Error).message);}
    }
  }
  // A long captured page can contribute many evidence chunks but its original
  // transcript belongs in the portable file ONCE, not once per matching chunk.
  const uniqueSourceIds=[...new Set(pack.sources.map(source=>source.sourceId))];
  const fullSources=opts.includeFullSources===false?[]:uniqueSourceIds.flatMap(sourceId=>{
    const saved=store.readSource(opts.project,sourceId);
    return saved?[{sourceId:saved.id,title:saved.title,content:saved.content,
      url:saved.url,capturedAt:saved.capturedAt}]:[];
  });
  // The portable brief prioritizes the provider-produced analyzed digest over a
  // verbose full answer, while preserving the source index and citations.
  const compactHandoffMarkdown=createHandoffMarkdown({project:opts.project,question,pack,
    answer:digest?null:answer,answerMode,digest});
  const handoffMarkdown=createHandoffMarkdown({project:opts.project,question,pack,answer,answerMode,digest,fullSources});
  return {
    pack,
    answer,
    answerMode,
    handoffMarkdown,
    compactHandoffMarkdown,
    handoff:{markdown:handoffMarkdown,digestProvider,sourceCount:pack.sources.length},
    plannedQueries,
    warnings,
    grounding:{status:pack.sources.length?'evidence_available':'no_relevant_evidence',project:store.getProject(opts.project)?.name??opts.project,
      policy:evidenceOnly?'captured-sources-only':'general-guidance-opt-in',sourceCount:pack.sources.length},
    searchHits:evidence.length,
    retrieval:{lexicalHits:lexical.length,semanticHits,method:semanticHits?'lexical+semantic RRF':plannedQueries.length?'local BM25 + Groq expansions':'local lexical BM25'},
  };
}
