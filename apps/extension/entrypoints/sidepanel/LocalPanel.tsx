import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { buildLocalCapturePayload } from '../../utils/localPayload';
import { ensureCaptureHostPermission } from '../../utils/hostPermission';
import { contextFilename, setContextDragData } from '../../utils/drag';
import './scimem-glass.css';
import {localApiRequest,isLocalPairingExpired,clearRejectedPairing,loadOrCreateInstallationId,LOCAL_TOKEN_KEY,LOCAL_PROJECT_KEY} from '../../utils/localBridge';

const LOCAL_API = 'http://127.0.0.1:4318';
const LOCAL_TOKEN=LOCAL_TOKEN_KEY;
const LOCAL_PROJECT=LOCAL_PROJECT_KEY;

interface Project {id:string;name:string;sourceCount?:number;lastCapturedAt?:string|null}
interface Source {id:string;title:string;url:string|null;capturedAt:string;platform:string;preview?:string}
interface AnswerSource {ref:string;title:string;sourceId:string;url:string|null}
interface SearchHit {sourceId:string;chunkId:string;title:string;url:string|null;capturedAt:string;score:number;text:string}
interface LocalCapture {
  url:string;title:string;html:string;content?:string;captureNote?:string|null;selectedText:string;
  metadata?:{canonicalUrl?:string;description?:string;author?:string;publishedAt?:string;siteName?:string;language?:string;keywords?:string[]};
}

function request<T>(path:string,token:string|null,body?:unknown,installationId?:string):Promise<T>{
  return localApiRequest<T>(LOCAL_API,path,token,browser.runtime.id||'',body,installationId);
}

export default function LocalPanel() {
  const [token,setToken]=useState<string|null>(null);
  const [installationId,setInstallationId]=useState('');
  const [loading,setLoading]=useState(true);
  const [pairCode,setPairCode]=useState('');
  const [project,setProject]=useState('');
  const [activePageUrl,setActivePageUrl]=useState('');
  const [activeTabId,setActiveTabId]=useState<number|null>(null);
  const [nvidiaConfigured,setNvidiaConfigured]=useState(false);
  const [createEmbeddings,setCreateEmbeddings]=useState(false);
  const [retrievalSummary,setRetrievalSummary]=useState('');
  const [projects,setProjects]=useState<Project[]>([]);
  const [tab,setTab]=useState<'capture'|'ask'|'handoff'|'sources'>('capture');
  const [question,setQuestion]=useState('');
  const [budget,setBudget]=useState(2000);
  const [sourceLookup,setSourceLookup]=useState('');
  const [sourceSearch,setSourceSearch]=useState('');
  const [searchHits,setSearchHits]=useState<SearchHit[]>([]);
  const [searchedQuery,setSearchedQuery]=useState('');
  const [pack,setPack]=useState('');
  const [fullReadme,setFullReadme]=useState('');
  const [handoffMode,setHandoffMode]=useState<'compressed'|'full'>('compressed');
  const [answer,setAnswer]=useState('');
  const [answerSources,setAnswerSources]=useState<AnswerSource[]>([]);
  const [answerEngine,setAnswerEngine]=useState('');
  const [useAI,setUseAI]=useState(true);
  const [onlySavedSources,setOnlySavedSources]=useState(true);
  const [sources,setSources]=useState<Source[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [pairingIssue,setPairingIssue]=useState(false);

  /** Never keep retrying a rejected token. Keep the user's project choice intact. */
  async function authorizedRequest<T>(path:string,body?:unknown):Promise<T> {
    try{return await request<T>(path,token,body,installationId);}
    catch(error){
      if(isLocalPairingExpired(error)){
        const rejectedToken=token;
        let shouldReset=true;
        try{
          shouldReset=await clearRejectedPairing(browser.storage.local,rejectedToken??undefined);
        }catch{
          // If storage cannot be read, do not risk deleting a newer valid pairing.
          shouldReset=false;
          setMessage('Extension authorization failed. Click Repair pairing to reconnect without deleting saved sources.');
        }
        if(shouldReset){
          setToken(current=>current===rejectedToken?null:current);
          setProjects([]);
          setSources([]);
        setSearchHits([]);
          setPack('');
          setFullReadme('');
          setNvidiaConfigured(false);
          setPairingIssue(true);
          setMessage(error.message);
        }
      }
      throw error;
    }
  }


  useEffect(()=>{
    void (async()=>{
      const [stored,profileId]=await Promise.all([
        browser.storage.local.get([LOCAL_TOKEN,LOCAL_PROJECT]),
        loadOrCreateInstallationId(browser.storage.local),
      ]);
      setInstallationId(profileId);
      setToken(typeof stored[LOCAL_TOKEN]==='string'?stored[LOCAL_TOKEN] as string:null);
      setProject(typeof stored[LOCAL_PROJECT]==='string'?stored[LOCAL_PROJECT] as string:'');
      setLoading(false);
    })().catch(e=>{setMessage((e as Error).message);setLoading(false);});
  },[]);
  useEffect(()=>{
    let mounted=true;
    const refreshActivePage=()=>{
      void browser.tabs.query({active:true,lastFocusedWindow:true})
        .then(([activeTab])=>{if(mounted){setActivePageUrl(activeTab?.url||'');setActiveTabId(activeTab?.id??null);}})
        .catch(()=>{if(mounted){setActivePageUrl('');setActiveTabId(null);}});
    };
    const onTabActivated=()=>refreshActivePage();
    const onTabUpdated=(_tabId:number,changeInfo:{url?:string;status?:string})=>{
      if(changeInfo.url || changeInfo.status==='complete')refreshActivePage();
    };
    refreshActivePage();
    browser.tabs.onActivated.addListener(onTabActivated);
    browser.tabs.onUpdated.addListener(onTabUpdated);
    return ()=>{
      mounted=false;
      browser.tabs.onActivated.removeListener(onTabActivated);
      browser.tabs.onUpdated.removeListener(onTabUpdated);
    };
  },[]);

  useEffect(()=>{
    if(token&&installationId){
      void authorizedRequest<{semanticSearch:{configured:boolean}}>('capabilities')
        .then(data=>{setNvidiaConfigured(data.semanticSearch.configured);setCreateEmbeddings(data.semanticSearch.configured);})
        .catch(()=>setNvidiaConfigured(false));
      void authorizedRequest<{projects:Project[]}>('projects')
        .then(data=>setProjects(data.projects))
        .catch(error=>{
          if(isLocalPairingExpired(error))return; // authorizedRequest already showed repair UI
          setMessage('Cannot reach local memory. Run scimem start to bring up its dashboard. '+(error as Error).message);
        });
    }
  },[token,installationId]);
  useEffect(()=>{
    if(token && installationId && tab==='sources' && project.trim()) void loadSources();
  // load only when source tab or project changes
  },[token,tab,project,installationId]);
  useEffect(()=>{
    if(project.trim())void browser.storage.local.set({[LOCAL_PROJECT]:project.trim()});
    setPack('');setFullReadme('');setSearchHits([]);setSearchedQuery('');setHandoffMode('compressed');setAnswer('');setAnswerSources([]);setAnswerEngine('');setRetrievalSummary('');
  },[project]);

  async function pair(){
    const code=pairCode.trim().toUpperCase();
    if(!code){setMessage('Enter the eight-character code shown by the cockpit.');return;}
    if(!installationId){setMessage('Chrome profile is still initializing. Try again.');return;}
    setBusy(true);setMessage('');
    try{
      const data=await request<{token:string}>('pair/claim',null,{code,installationId},installationId);
      await browser.storage.local.set({[LOCAL_TOKEN]:data.token});
      setToken(data.token);
      setPairingIssue(false);
      setPairCode('');
      setMessage('Paired. Pick a project and capture a page.');
    }catch(e){setMessage((e as Error).message+' — Open the local dashboard and create a new code.');}
    finally{setBusy(false);}
  }
  async function disconnect(){
    await browser.storage.local.remove(LOCAL_TOKEN);
    setToken(null);setPairingIssue(true);setProjects([]);setSources([]);setPack('');setAnswer('');
    setMessage('Extension pairing cleared. Your project and saved sources remain unchanged. Generate a new Extension pairing code in the local Scimem dashboard.');
  }
  async function capture(selectedOnly=false){
    if(!project.trim()){setMessage('Enter a project name first.');return;}
    setBusy(true);setMessage('');setPack('');
    try{
      // This is the first awaited operation after the user's click. Chrome
      // therefore presents its optional host permission prompt in user context.
      await ensureCaptureHostPermission(activePageUrl,browser.permissions);
      const response=await browser.runtime.sendMessage({type:'scimem:capture-local',tabId:activeTabId,expectedUrl:activePageUrl}) as
        {ok:boolean;data?:LocalCapture;error?:string};
      if(!response?.ok || !response.data)throw new Error(response?.error||'Cannot read this tab');
      const captured=response.data;
      const payload=buildLocalCapturePayload(captured,selectedOnly,project);
      const result=await authorizedRequest<{
        deduped:boolean;chunks:number;indexedChunks:number;textChars:number;wordCount:number;
        title:string;url:string;platform:string;sourceId:string;project:string;
        embedded:number;semanticIndex:{total:number;embedded:number;complete:boolean};warnings:string[];
      }>('capture',{...payload,remoteNvidia:createEmbeddings});
      const searchStatus=result.indexedChunks+' local search chunks';
      const vectorStatus=createEmbeddings?' · NVIDIA vectors '+result.semanticIndex.embedded+'/'+result.semanticIndex.total:' · NVIDIA embeddings not requested';
      setMessage((result.deduped?'Identical readable content already saved':'Saved '+result.wordCount.toLocaleString()+' words')+
        ' · '+searchStatus+vectorStatus+' · Project: '+result.project+' · Source ID: '+result.sourceId+
        (captured.captureNote?' · '+captured.captureNote:'')+
        (result.warnings?.length?' · '+result.warnings.join(' · '):''));
      setFullReadme('');
      const data=await authorizedRequest<{projects:Project[]}>('projects');
      setProjects(data.projects);
    }catch(e){if(!isLocalPairingExpired(e))setMessage('Capture failed: '+(e as Error).message);}
    finally{setBusy(false);}
  }
  async function ask(){
    if(!project.trim()||!question.trim()){setMessage('Choose a project and type a question.');return;}
    setBusy(true);setMessage('');setPack('');setAnswer('');setAnswerSources([]);setAnswerEngine('');
    try{
      const data=await authorizedRequest<{
        pack:{markdown:string;sources:AnswerSource[];compiledTokens:number;rawTokens:number};
        answer:string|null;
        answerMode:string;
        handoffMarkdown:string;compactHandoffMarkdown?:string;
        handoff?:{digestProvider:string|null};
        warnings:string[];
        searchHits:number;
        retrieval:{method:string;lexicalHits:number;semanticHits:number};
      }>('ask',{project,question,budget,remoteGroq:useAI,
        responseMode:useAI?'answer':'evidence',requireEvidence:onlySavedSources,enhanceHandoff:useAI});
      setPack(data.compactHandoffMarkdown||data.pack.markdown);
      setHandoffMode('compressed');
      setAnswer(data.answer||'');
      setAnswerSources(data.pack.sources);
      setAnswerEngine(data.answerMode);
      const count=data.pack.sources.length;
      setRetrievalSummary(count+' saved source(s) · '+data.retrieval.method+
        ' · '+data.retrieval.lexicalHits+' keyword hits · '+data.retrieval.semanticHits+' semantic hits');
      if(data.answer){
        setMessage('Answered using '+data.answerMode.replace('remote-','')+
          ' · '+count+' saved source(s) · '+(data.handoff?.digestProvider?'AI-compressed handoff':'portable handoff'));
      }else if(useAI) {
        setMessage(data.warnings.join(' · ')||'No answer provider available. Configure a Groq or OpenRouter key in the dashboard.');
      }else {
        setMessage(count+' saved source(s) compressed locally. Open Handoff to export.');
      }
    }catch(e){if(!isLocalPairingExpired(e))setMessage('Ask failed: '+(e as Error).message);}
    finally{setBusy(false);}
  }
  const activeHandoff=handoffMode==='full'?fullReadme:pack;
  const handoffFilename=contextFilename(project,handoffMode);
  async function loadFullReadme(){
    if(!project.trim()){setMessage('Choose a project first.');return;}
    if(fullReadme){setHandoffMode('full');return;}
    setBusy(true);setMessage('Collecting all saved sources in '+project+'…');
    const selected=project;
    try{
      const data=await authorizedRequest<{markdown:string;bytes:number}>('export/project?project='+encodeURIComponent(selected));
      if(selected!==project)return;
      setFullReadme(data.markdown);setHandoffMode('full');
      setMessage('Full Project README ready · '+(data.bytes/1024).toFixed(1)+' KB · every saved source in '+project);
    }catch(e){if(!isLocalPairingExpired(e))setMessage('Unable to export this project: '+(e as Error).message);}
    finally{setBusy(false);}
  }
  async function copyAnswer(){
    if(!answer)return;
    try{await navigator.clipboard.writeText(answer);setMessage('Answer copied.');}
    catch{setMessage('Clipboard unavailable. Select and copy the answer text.');}
  }
  async function copyPack(){
    if(!activeHandoff)return;
    try{await navigator.clipboard.writeText(activeHandoff);setMessage((handoffMode==='full'?'Full Project README':'Compressed handoff')+' copied. Paste it into your AI chat.');}
    catch{setMessage('Clipboard access was blocked. Drag the context card or download the Markdown file instead.');}
  }
  function downloadPack(){
    if(!activeHandoff)return;
    const blob=new Blob([activeHandoff],{type:'text/markdown;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement('a');
    anchor.href=url;anchor.download=handoffFilename;
    document.body.append(anchor);anchor.click();anchor.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1500);
    setMessage('Downloaded '+handoffFilename+'.');
  }
  async function locateSource(){
    if(!sourceLookup.trim()){setMessage('Paste a saved source ID first.');return;}
    try{
      const data=await authorizedRequest<{source:{title:string;project:string;id:string;capturedAt:string}}>(
        'source/locate?id='+encodeURIComponent(sourceLookup.trim()));
      setProject(data.source.project);
      setTab('sources');
      setMessage('Found '+data.source.title+' in project '+data.source.project+'. Source ID: '+data.source.id);
    }catch(e){if(!isLocalPairingExpired(e))setMessage('Source lookup failed: '+(e as Error).message);}
  }
  async function searchSavedSources(){
    const query=sourceSearch.trim();
    if(!project.trim()||!query){setMessage('Select a project and enter a search question.');return;}
    setBusy(true);setMessage('');
    try{
      const data=await authorizedRequest<{hits:SearchHit[]}>(
        'search?project='+encodeURIComponent(project)+'&q='+encodeURIComponent(query)+'&limit=12',
      );
      setSearchHits(data.hits);
      setSearchedQuery(query);
      setMessage(data.hits.length
        ?'Found '+data.hits.length+' matching evidence chunks in '+project+'. Results are from saved sources.'
        :'No relevant captured sources matched. Check the selected dataset or capture the page first.');
    }catch(error){
      if(!isLocalPairingExpired(error))setMessage('Source search failed: '+(error as Error).message);
    }finally{setBusy(false);}
  }
  async function loadSources(){
    try{
      const data=await authorizedRequest<{sources:Source[]}>('trace?project='+encodeURIComponent(project));
      setSources(data.sources);
    }catch(e){if(!isLocalPairingExpired(e))setMessage('Trace unavailable: '+(e as Error).message);}
  }

  const field='scimem-input w-full rounded-xl border border-white/10 bg-[#111924] px-3 py-3 text-sm text-slate-100 outline-none focus:border-[#8cf2cb]';
  const primary='scimem-primary rounded-xl bg-[#8cf2cb] px-4 py-3 text-xs font-bold text-[#10221c] disabled:opacity-50';
  const secondary='scimem-secondary rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-xs font-semibold text-slate-200 disabled:opacity-50';

  if(loading) return <div className="min-h-screen bg-[#090e15] p-7 text-sm text-slate-400">Connecting to local Scimem…</div>;

  return (
    <main className="scimem-shell flex min-h-screen flex-col bg-[#090e15] text-slate-100">
      <header className="scimem-header border-b border-white/10 px-5 pb-5 pt-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl border border-emerald-400/50 bg-emerald-900/30 text-xl font-black text-[#8cf2cb]">S</span>
            <div><h1 className="text-base font-bold tracking-tight">SCIMEM <span className="text-[#8cf2cb]">Local</span></h1>
              <p className="text-[10px] text-slate-500">Research → evidence → portable context</p></div>
          </div>
          {token && <button onClick={()=>void disconnect()} className="text-[11px] text-slate-400 underline">Repair pairing</button>}
        </div>
      </header>
      {!token?(
        <section className="space-y-5 px-5 py-7">
          <div className="rounded-2xl border border-emerald-400/20 bg-[#11271f] p-5">
            <p className="text-[11px] font-semibold text-[#8cf2cb]">ONE-TIME CONNECTION</p>
            <h2 className="mt-2 text-xl font-semibold">Pair with your local memory</h2>
            <p className="mt-3 text-xs leading-6 text-slate-300">Start Scimem once with scimem start; keep its local dashboard running. Open <b>127.0.0.1:4318</b> and select Generate Extension pairing code.</p>
          </div>
          {pairingIssue&&<div role="alert" className="rounded-xl border border-amber-300/40 bg-amber-300/10 p-4 text-xs leading-6 text-amber-100">
            <strong className="block text-sm">Pairing needs repair</strong>
            <p>Your existing project and saved sources are safe. Reload SCIMEM Local at <code>chrome://extensions</code>, then generate a fresh <b>Extension pairing code</b> in the dashboard and enter it below. Do not use an MCP code.</p>
          </div>}
          <a className={secondary+' block text-center'} href="http://127.0.0.1:4318/" target="_blank" rel="noopener noreferrer">Open local Scimem dashboard ↗</a>
          <form onSubmit={e=>{e.preventDefault();void pair();}} className="space-y-3">
            <label htmlFor="pairCode" className="block text-xs text-slate-400">Enter the eight-character pairing code</label>
            <input id="pairCode" value={pairCode} maxLength={8} autoCapitalize="characters"
              onChange={e=>setPairCode(e.target.value.toUpperCase())} className={field+' font-mono tracking-[.3em]'} placeholder="ABCDEFGH" />
            <button disabled={busy || !pairCode.trim()} className={primary+' w-full'} type="submit">{busy?'Pairing…':'Connect extension'}</button>
          </form>
          <p className="text-xs leading-5 text-slate-500">Pairing is private to this Chrome profile; connecting here will not log out other Chrome profiles. Your selected project and saved sources survive an expired pairing (401).</p>
        </section>
      ):(
        <>
          <div className="scimem-projectbar border-b border-white/10 px-5 py-4">
            <label htmlFor="localProject" className="mb-2 block text-[11px] font-semibold text-slate-400">Current project</label>
            <input id="localProject" list="localProjects" className={field} value={project}
              onChange={e=>setProject(e.target.value)} placeholder="Choose or create a project" />
            <datalist id="localProjects">{projects.map(item=><option key={item.id} value={item.name}/>)}</datalist>
            {projects.length>0&&<div className="mt-3 flex flex-wrap gap-2">
              {projects.slice(0,8).map(item=><button key={item.id} onClick={()=>setProject(item.name)}
                className={'rounded-lg border px-2.5 py-1.5 text-[10px] '+(project===item.name?'border-emerald-300 bg-emerald-900/30 text-emerald-100':'border-white/15 text-slate-400')}>
                {item.name} <span className="opacity-60">{item.sourceCount??0}</span>
              </button>)}
            </div>}
          </div>
          <nav className="scimem-tabbar grid grid-cols-4 gap-1 border-b border-white/10 px-3 py-3" aria-label="Extension tabs">
            {(['capture','ask','handoff','sources'] as const).map(name=><button key={name} onClick={()=>setTab(name)}
              className={'scimem-navtab rounded-lg px-3 py-2.5 text-xs capitalize '+(tab===name?'is-selected bg-[#17382e] text-[#8cf2cb]':'text-slate-400 hover:bg-white/5')}>{name}</button>)}
          </nav>
          <section className="scimem-body flex-1 space-y-4 px-5 py-5">
            {tab==='capture' && <>
              <p className="text-xs leading-6 text-slate-400">Capture all readable sections currently loaded in the active page, including code and appendix sections, into <b className="text-slate-100">{project||'a project'}</b>. For private chats, capture only content you consent to retain.</p>
              <p className="text-[11px] text-slate-500">Active website: <span className="text-slate-300">{(()=>{try{return new URL(activePageUrl).hostname;}catch{return 'Unavailable';}})()}</span>. On first capture, Chrome asks permission for this website only.</p>
              <button className={primary+' w-full'} disabled={busy || !activePageUrl} onClick={()=>void capture(false)}>{busy?'Capturing and indexing…':'Capture complete readable page'}</button>
              <button className={secondary+' w-full'} disabled={busy || !activePageUrl} onClick={()=>void capture(true)}>Capture selected text only</button>
              <label className="flex items-start gap-2 rounded-xl border border-emerald-400/20 bg-[#11221f] p-3 text-xs leading-5">
                <input type="checkbox" checked={createEmbeddings} disabled={!nvidiaConfigured} onChange={e=>setCreateEmbeddings(e.target.checked)}
                  className="mt-1 size-4 shrink-0 accent-emerald-300"/>
                <span><b>Create NVIDIA semantic embeddings</b><span className="mt-1 block text-[11px] text-slate-400">
                  Local text search always works. Enabling this also sends redacted content chunks to NVIDIA for semantic vector search.
                  {nvidiaConfigured?'':' Configure the NVIDIA key in the local dashboard to enable this.'}</span></span>
              </label>
              <p className="text-[11px] text-slate-500">Full readable page content is stored in local SQLite and split into searchable chunks. Hidden/unloaded chat history cannot be captured; form fields, scripts, screenshots and network requests are excluded.</p>
            </>}
            {tab==='ask' && <>
              <label htmlFor="localQuestion" className="text-xs text-slate-400">What do you need to recall?</label>
              <textarea id="localQuestion" rows={4} value={question} onChange={e=>setQuestion(e.target.value)}
                className={field} placeholder="What did we decide about architecture, a bug, a source, or a feature?" />
              <div className="rounded-xl border border-emerald-400/15 bg-emerald-950/20 p-3 text-[11px] leading-5 text-slate-300">
                <b className="text-[#8cf2cb]">Evidence-first retrieval · local by default</b>
                <p className="mt-1">Ask a technical question and receive commands or steps directly. Configured OpenRouter/Groq keys are used when AI answer is enabled. By default, no matching saved source means no model-generated answer. Turn off “Saved sources only” for general guidance. Exports preserve source IDs and citations.</p>
              </div>
              <label className="flex items-start gap-2 rounded-xl border border-[#8cf2cb]/20 bg-[#11221f] p-3 text-xs leading-5">
                <input type="checkbox" checked={useAI} onChange={e=>setUseAI(e.target.checked)}
                  className="mt-1 size-4 shrink-0 accent-emerald-300"/>
                <span><b>AI answer & compressed handoff</b><span className="mt-1 block text-[11px] text-slate-400">
                  Sends the question and selected cited evidence to your configured OpenRouter or Groq provider.
                  Uncheck for local-only evidence, without remote AI requests.</span></span>
              </label>
              <label className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/5 p-3 text-xs leading-5">
                <input type="checkbox" checked={onlySavedSources} onChange={e=>setOnlySavedSources(e.target.checked)}
                  className="mt-1 size-4 shrink-0 accent-emerald-300"/>
                <span><b>Answer from saved sources only</b><span className="mt-1 block text-[11px] text-slate-400">
                  If this project's evidence doesn't match, Scimem says so rather than giving an unrelated generic answer.</span></span>
              </label>
              <label htmlFor="localBudget" className="block text-xs text-slate-400">Markdown context budget</label>
              <select id="localBudget" value={budget} onChange={e=>setBudget(Number(e.target.value))}
                className={field} aria-label="Context compression budget">
                <option value={1000}>1,000 tokens</option><option value={2000}>2,000 tokens</option>
                <option value={4000}>4,000 tokens</option><option value={8000}>8,000 tokens</option>
              </select>
              <button className={primary+' w-full'} disabled={busy || !question.trim()} onClick={()=>void ask()}>
                {busy?'Answering…':'Get answer'}
              </button>
              {retrievalSummary&&<p className="rounded-lg border border-white/10 bg-white/5 p-3 text-[11px] leading-5 text-slate-300">{retrievalSummary}</p>}
              {answer&&<article className="space-y-3 rounded-xl border border-[#8cf2cb]/25 bg-[#10231e] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold text-[#8cf2cb]">Answer · {answerEngine.replace('remote-','')}</h2>
                  <button className={secondary+' !py-2'} onClick={()=>void copyAnswer()}>Copy answer</button>
                </div>
                <div className="space-y-2 text-[12px] leading-6 text-slate-100">
                  {answer.split(/(```[\s\S]*?```)/g).filter(Boolean).map((part,index)=>part.startsWith('```')
                    ?<pre key={index} className="overflow-x-auto rounded-lg border border-white/15 bg-black/40 p-3 font-mono text-[11px] whitespace-pre-wrap">{part.replace(/^```[^\n]*\n?/,'').replace(/\n?```$/,'')}</pre>
                    :<p key={index} className="whitespace-pre-wrap">{part}</p>)}
                </div>
              </article>}
              {answerSources.length>0&&<div className="rounded-xl border border-white/15 bg-white/5 p-3 text-[11px] leading-5 text-slate-300">
                <p className="mb-2 font-semibold text-emerald-200">Retrieved saved sources</p>
                {answerSources.slice(0,6).map(source=><p key={source.sourceId} className="mt-1 break-words">
                  {source.ref} {source.title} · <span className="font-mono">{source.sourceId.slice(0,12)}…</span>
                  {source.url&&<a href={source.url} target="_blank" rel="noopener noreferrer" className="ml-1 underline text-emerald-200">Original URL</a>}
                </p>)}
              </div>}
              {pack&&<button onClick={()=>setTab('handoff')} className={secondary+' w-full'}>Open compressed Markdown handoff</button>}
            </>}
            {tab==='handoff' && <>
              <div className="scimem-section-intro">
                <p className="scimem-eyebrow">PORTABLE KNOWLEDGE</p>
                <h2>Choose how much to carry.</h2>
                <p>Use a brief for your next AI conversation, or a complete archive of everything saved in this project. Both formats can be dragged, copied, or downloaded.</p>
              </div>
              <div className="scimem-handoff-modes" role="group" aria-label="Choose export format">
                <button type="button" aria-pressed={handoffMode==='compressed'}
                  onClick={()=>setHandoffMode('compressed')}
                  className={'scimem-choice '+(handoffMode==='compressed'?'is-active':'')}>
                  <span className="scimem-choice-icon">✧</span>
                  <span><b>Compressed AI handoff</b><small>Relevant evidence · short and cited</small></span>
                </button>
                <button type="button" disabled={busy || !project.trim()} aria-pressed={handoffMode==='full'}
                  onClick={()=>void loadFullReadme()}
                  className={'scimem-choice '+(handoffMode==='full'?'is-active':'')}>
                  <span className="scimem-choice-icon">▤</span>
                  <span><b>Full Project README</b><small>All sources · complete saved text</small></span>
                </button>
              </div>
              <p className="scimem-handoff-hint">{handoffMode==='full'
                ?'Everything already captured in this selected project, not just search matches. The complete file may be large.'
                :'Ask a memory question to create the short brief. AI analysis uses your configured Groq / OpenRouter provider only when enabled.'}</p>
              {!activeHandoff&&handoffMode==='compressed'&&
                <button onClick={()=>setTab('ask')} className={secondary+' w-full'}>Ask a question to create a compressed handoff →</button>}
              {!activeHandoff&&handoffMode==='full'&&
                <button disabled={busy} onClick={()=>void loadFullReadme()} className={primary+' w-full'}>{busy?'Reading saved project sources…':'Load full project README'}</button>}
              {activeHandoff&&<article className="scimem-handoff-card space-y-3 rounded-xl border p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#d4ff9a]">{handoffMode==='full'?'Full source archive ready':'Compressed context ready'}</p>
                    <p className="mt-1 text-[10px] text-slate-300">{handoffFilename} · {(new Blob([activeHandoff]).size/1024).toFixed(1)} KB</p>
                  </div>
                  <span className="scimem-drag-label">DRAG ⇗</span>
                </div>
                <div draggable={true}
                  onDragStart={event=>setContextDragData(event.dataTransfer,activeHandoff,project,handoffMode)}
                  title="Drag the entire Markdown file into an AI chat. Preview is truncated, exported file is not."
                  aria-label={'Draggable '+(handoffMode==='full'?'full project README':'compressed AI handoff')}
                  className="scimem-draggable max-h-[42vh] cursor-grab overflow-auto whitespace-pre-wrap break-words rounded-lg border border-dashed p-3 font-mono text-[10px] leading-5 active:cursor-grabbing">
                  {activeHandoff.slice(0,1700)}{activeHandoff.length>1700?'\n\n… Preview only. File, copy and download include ALL selected text.':''}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={()=>void copyPack()} className={secondary}>Copy Markdown</button>
                  <button onClick={downloadPack} className={primary}>Download .md</button>
                </div>
                <p className="text-[10px] leading-4 text-slate-300">If the destination blocks file drops, download the .md and attach it manually. Unloaded chat history cannot be restored from an earlier incomplete capture.</p>
              </article>}
            </>}
            {tab==='sources' && <>
              <form onSubmit={e=>{e.preventDefault();void searchSavedSources();}} className="space-y-2 rounded-xl border border-violet-300/25 bg-violet-950/40 p-3">
                <label htmlFor="sourceSearch" className="block text-sm font-semibold text-white">Search saved project evidence</label>
                <p className="text-[11px] leading-5 text-slate-300">Find names, topics and recent captures in <b>{project||'your selected project'}</b>, without spending AI tokens. Alternate name spellings are supported.</p>
                <input id="sourceSearch" className={field} value={sourceSearch}
                  onChange={e=>setSourceSearch(e.target.value)} placeholder="Who is Rajnikanth?" />
                <button type="submit" disabled={busy||!sourceSearch.trim()||!project.trim()} className={primary+' w-full'}>Search saved sources</button>
              </form>
              {searchedQuery&&<div aria-live="polite" className="space-y-2">
                <p className="text-xs text-slate-300">{searchHits.length} result(s) for “{searchedQuery}” in {project}</p>
                {searchHits.map(hit=><article key={hit.chunkId} className="rounded-xl border border-violet-300/20 bg-white/5 p-3">
                  <p className="text-sm font-semibold">{hit.title}</p>
                  <p className="mt-1 text-[10px] text-slate-400">Saved {new Date(hit.capturedAt).toLocaleString()} · Source {hit.sourceId.slice(0,12)}…</p>
                  <p className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words text-xs leading-5 text-slate-200">{hit.text.slice(0,450)}</p>
                  {hit.url&&/^https?:\/\//i.test(hit.url)&&
                    <a href={hit.url} target="_blank" rel="noopener noreferrer" className="mt-2 block truncate text-xs text-[#caff94] underline">Original source: {hit.url}</a>}
                </article>)}
              </div>}
              <label htmlFor="sourceLookup" className="text-xs text-slate-400">Find saved source across all projects</label>
              <input id="sourceLookup" value={sourceLookup} onChange={e=>setSourceLookup(e.target.value)}
                className={field} spellCheck={false} placeholder="Paste source ID from MCP" />
              <button onClick={()=>void locateSource()} className={secondary+' w-full'}>Locate source and switch project</button>
              <button onClick={()=>void loadSources()} className={secondary+' w-full'}>Refresh captured sources</button>
              <p className="text-[11px] text-slate-500">Browse all source content in the local dashboard's Project library.</p>
              {sources.length===0?<p className="text-xs text-slate-500">No sources in this project yet.</p>:
                sources.slice(0,35).map(item=><div key={item.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                  <p className="truncate text-xs font-semibold">{item.title}</p>
                  <p className="mt-1 text-[10px] text-slate-500">{item.platform} · {new Date(item.capturedAt).toLocaleString()}</p>
                  {item.preview&&<p className="mt-2 line-clamp-2 text-[11px] leading-4 text-slate-400">{item.preview.slice(0,180)}</p>}
                  {item.url && /^https?:\/\//i.test(item.url) &&
                    <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-2 block truncate text-[11px] text-[#8cf2cb] underline">{item.url}</a>}
                </div>)}
            </>}
          </section>
        </>
      )}
      {message&&<footer className="sticky bottom-0 border-t border-white/10 bg-[#111b24] px-5 py-4 text-xs leading-5 text-[#a4dccc]" role="status">{message}</footer>}
    </main>
  );
}
