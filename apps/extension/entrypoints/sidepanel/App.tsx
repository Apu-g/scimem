import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { browser } from 'wxt/browser';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../utils/config';
import {
  apiCall, apiCallText, API_BASE_KEY, clearSession, getApiBase, getStored,
  LAST_PROJECT_KEY, setStored,
} from '../../utils/api';
import { contextFilename, setContextDragData } from '../../utils/drag';
import type {
  AskResult, CapturePageData, CapturePageResult, ProjectRow, StoredSession, TraceResult,
} from '../../utils/types';

type Tab = 'capture' | 'ask' | 'memory' | 'export';

const NAV: Array<{ id: Tab; label: string; icon: string }> = [
  { id: 'capture', label: 'Capture', icon: '＋' },
  { id: 'ask', label: 'Ask', icon: '⌕' },
  { id: 'memory', label: 'Memory', icon: '◫' },
  { id: 'export', label: 'Export', icon: '↗' },
];

function shortHost(value: string): string {
  try { return new URL(value).hostname.replace(/^www\./, ''); } catch { return value; }
}
function dateLabel(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
function statusClass(status: string): string {
  if (status === 'CONFLICTING') return 'border-rose-500/30 bg-rose-500/10 text-rose-300';
  if (status === 'SUPERSEDED') return 'border-zinc-700 bg-zinc-800/70 text-zinc-400';
  if (status === 'UNVERIFIED' || status === 'EXPIRED') return 'border-amber-500/30 bg-amber-500/10 text-amber-300';
  return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300';
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<StoredSession | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);

  const [projectName, setProjectName] = useState('');
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [tab, setTab] = useState<Tab>('capture');

  const [capBusy, setCapBusy] = useState(false);
  const [capMsg, setCapMsg] = useState<string | null>(null);
  const [capResult, setCapResult] = useState<CapturePageResult | null>(null);
  const [pageData, setPageData] = useState<CapturePageData | null>(null);

  const [question, setQuestion] = useState('');
  const [asOf, setAsOf] = useState('');
  const [budget, setBudget] = useState(3000);
  const [askBusy, setAskBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [askNote, setAskNote] = useState<string | null>(null);
  const [askResult, setAskResult] = useState<AskResult | null>(null);

  const [trace, setTrace] = useState<TraceResult | null>(null);
  const [traceBusy, setTraceBusy] = useState(false);
  const [traceMsg, setTraceMsg] = useState<string | null>(null);

  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [analysis, setAnalysis] = useState('');
  const [analysisMsg, setAnalysisMsg] = useState<string | null>(null);
  const [contextMd, setContextMd] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const [apiBase, setApiBase] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const token = useMemo(() => session?.access_token ?? '', [session]);
  const activeProject = (projectName || projects[0]?.name || '').trim();

  useEffect(() => {
    void (async () => {
      try {
        const [stored, base, savedProject] = await Promise.all([
          getStored<StoredSession>('scimem_session_v1'), getApiBase(), getStored<string>(LAST_PROJECT_KEY),
        ]);
        setApiBase(base);
        if (stored?.access_token) {
          setSession(stored);
          if (savedProject) setProjectName(savedProject);
          await loadProjects(stored.access_token, savedProject);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (projectName.trim()) void setStored(LAST_PROJECT_KEY, projectName.trim());
  }, [projectName]);

  useEffect(() => {
    if (tab === 'memory' && session) void loadMemory();
  }, [tab, session, projectName]);

  async function loadProjects(tk: string, preferred?: string) {
    try {
      const result = await apiCall<{ projects: ProjectRow[] }>('/api/projects', { token: tk });
      const rows = result.projects ?? [];
      setProjects(rows);
      if (!preferred && !projectName && rows[0]?.name) setProjectName(rows[0].name);
    } catch {
      setProjects([]);
    }
  }

  async function doSignIn() {
    if (!email.trim() || !password || authBusy) return;
    setAuthBusy(true);
    setAuthMsg(null);
    try {
      const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error || !data.session) {
        setAuthMsg(error?.message ?? 'Sign-in did not return a session.');
        return;
      }
      const stored: StoredSession = {
        access_token: data.session.access_token,
        ...(data.session.refresh_token ? { refresh_token: data.session.refresh_token } : {}),
        ...(data.session.user.email ? { email: data.session.user.email } : {}),
      };
      await setStored('scimem_session_v1', stored);
      setSession(stored);
      await loadProjects(stored.access_token);
      setPassword('');
      setEmail('');
    } catch (error) {
      setAuthMsg((error as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function doSignOut() {
    await clearSession();
    setSession(null);
    setProjects([]);
    setTrace(null);
    setAskResult(null);
    setAnswer(null);
    setCapResult(null);
  }

  async function doCapture() {
    if (capBusy) return;
    setCapBusy(true);
    setCapMsg(null);
    setCapResult(null);
    try {
      const response = await browser.runtime.sendMessage({ type: 'scimem:capture' });
      if (!response?.ok) throw new Error(response?.error ?? 'The active tab could not be read.');
      const data = response.data as CapturePageData;
      setPageData(data);
      const result = await apiCall<CapturePageResult>('/api/capture-page', {
        method: 'POST',
        token,
        body: {
          url: data.url, title: data.title, html: data.html,
          screenshot: data.screenshot ?? undefined,
          projectName: projectName.trim() || undefined,
        },
      });
      setCapResult(result);
      if (result.project && !projects.some((project) => project.name === result.project)) {
        await loadProjects(token);
      }
    } catch (error) {
      setCapMsg((error as Error).message);
    } finally {
      setCapBusy(false);
    }
  }

  async function doCaptureSelection() {
    const selectedText = pageData?.selectedText?.trim() ?? '';
    if (!selectedText || capBusy) return;
    setCapBusy(true);
    setCapMsg(null);
    try {
      const result = await apiCall<CapturePageResult>('/api/capture', {
        method: 'POST', token,
        body: {
          content: selectedText,
          title: 'Selection from ' + (pageData?.title ?? pageData?.url ?? 'current page'),
          url: pageData?.url,
          projectName: projectName.trim() || undefined,
          sourceType: 'note',
        },
      });
      setCapResult({ ...result, title: 'Selected text', ...(pageData?.url ? { url: pageData.url } : {}) });
      setPageData((current) => current ? { ...current, selectedText: '' } : current);
    } catch (error) {
      setCapMsg((error as Error).message);
    } finally {
      setCapBusy(false);
    }
  }

  async function doAsk() {
    const prompt = question.trim();
    if (!prompt || askBusy) return;
    setAskBusy(true);
    setAskNote(null);
    setAnswer(null);
    setAskResult(null);
    try {
      const result = await apiCall<AskResult>('/api/ask', {
        method: 'POST', token,
        body: {
          question: prompt,
          projectName: activeProject || undefined,
          asOf: asOf ? new Date(asOf).toISOString() : undefined,
          budget,
          client: 'extension',
          signals: pageData?.url ? { currentUrl: pageData.url } : undefined,
        },
      });
      setAskResult(result);
      setAnswer(result.answer);
      setAskNote(result.note ?? null);
    } catch (error) {
      setAskNote((error as Error).message);
    } finally {
      setAskBusy(false);
    }
  }

  async function loadMemory() {
    if (!session || traceBusy) return;
    setTraceBusy(true);
    setTraceMsg(null);
    try {
      const result = await apiCall<TraceResult>(
        '/api/trace?projectName=' + encodeURIComponent(activeProject),
        { token },
      );
      setTrace(result);
    } catch (error) {
      setTraceMsg((error as Error).message);
    } finally {
      setTraceBusy(false);
    }
  }

  async function doAnalyze() {
    if (!activeProject || analysisBusy) return;
    setAnalysisBusy(true);
    setAnalysisMsg(null);
    try {
      const result = await apiCall<{ plain?: string; markdown?: string; latency_ms?: number }>(
        '/api/analyze?projectName=' + encodeURIComponent(activeProject), { token },
      );
      const text = result.plain || result.markdown || '';
      if (!text.trim()) throw new Error('The model returned an empty analysis.');
      setAnalysis(text);
      setAnalysisMsg(text.length.toLocaleString() + ' characters ready to drag.');
    } catch (error) {
      setAnalysisMsg((error as Error).message);
    } finally {
      setAnalysisBusy(false);
    }
  }

  async function doFetchContext(): Promise<string> {
    if (!activeProject || exportBusy) return '';
    setExportBusy(true);
    setExportMsg(null);
    try {
      const text = await apiCallText('/api/context-export?projectName=' + encodeURIComponent(activeProject));
      setContextMd(text);
      setExportMsg(Math.ceil(text.length / 1000) + 'k characters prepared.');
      return text;
    } catch (error) {
      setExportMsg((error as Error).message);
      return '';
    } finally {
      setExportBusy(false);
    }
  }

  async function doSaveContext(text: string) {
    const blobUrl = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = contextFilename(activeProject);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  }

  async function doExportContext() {
    const text = await doFetchContext();
    if (text) await doSaveContext(text);
  }

  async function saveApiBase() {
    const value = apiBase.trim().replace(/\/+$/, '') || 'http://localhost:3000';
    try {
      const parsed = new URL(value);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Use an http or https URL.');
      await setStored(API_BASE_KEY, value);
      setApiBase(value);
    } catch (error) {
      setExportMsg((error as Error).message);
    }
  }

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#090d0b] text-sm text-zinc-500">
        <div className="flex items-center gap-3"><span className="scimem-mark">S</span><span>Loading your memory…</span></div>
      </div>
    );
  }

  if (!session) {
    return (
      <main className="flex min-h-screen flex-col justify-between bg-[#090d0b] p-5 text-zinc-100">
        <div>
          <Brand />
          <div className="mt-12">
            <p className="scimem-eyebrow">PROJECT MEMORY, ON DEMAND</p>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight">Sign in to SCIMEM</h1>
            <p className="mt-2 text-sm leading-6 text-zinc-400">Capture the work you do in the browser. Retrieve decisions and evidence when you need them.</p>
          </div>
          <form className="mt-8 space-y-3" onSubmit={(event) => { event.preventDefault(); void doSignIn(); }}>
            <label className="block">
              <span className="scimem-label">Email address</span>
              <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="scimem-input mt-1.5" />
            </label>
            <label className="block">
              <span className="scimem-label">Password</span>
              <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" className="scimem-input mt-1.5" />
            </label>
            {authMsg && <Notice tone="error">{authMsg}</Notice>}
            <button type="submit" disabled={authBusy || !email.trim() || !password} className="scimem-primary w-full">
              {authBusy ? 'Signing in…' : 'Continue'}
              <span aria-hidden="true">→</span>
            </button>
          </form>
        </div>
        <p className="text-xs text-zinc-600">Your SCIMEM account · Web app and extension share the same workspace</p>
      </main>
    );
  }

  return (
    <div className="scimem-shell flex min-h-screen flex-col bg-[#090d0b] text-zinc-100">
      <header className="border-b border-white/[0.07] px-4 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <Brand />
          <div className="flex items-center gap-2">
            <span className="scimem-online-dot" />
            <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">Connected</span>
            <button onClick={doSignOut} title="Sign out" className="ml-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-zinc-400 transition hover:border-white/20 hover:text-white">Exit</button>
          </div>
        </div>
        <div className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.035] p-3">
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="project-picker" className="scimem-eyebrow">ACTIVE PROJECT</label>
            <span className="text-[10px] text-zinc-600">{projects.length} available</span>
          </div>
          <input
            id="project-picker" list="scimem-projects" value={projectName}
            onChange={(event) => setProjectName(event.target.value)}
            placeholder="Choose or name a project"
            className="w-full border-0 bg-transparent p-0 text-sm font-medium text-zinc-100 outline-none placeholder:text-zinc-600 focus:ring-0"
          />
          <datalist id="scimem-projects">{projects.map((project) => <option key={project.id} value={project.name} />)}</datalist>
          <p className="mt-1.5 text-[10px] leading-4 text-zinc-600">Capture creates a project if this name does not exist yet. Ask and Memory stay scoped to it.</p>
        </div>
      </header>

      <nav aria-label="SCIMEM tools" className="grid grid-cols-4 gap-1 border-b border-white/[0.07] px-3 py-2">
        {NAV.map((item) => (
          <button key={item.id} onClick={() => setTab(item.id)} aria-current={tab === item.id ? 'page' : undefined}
            className={'scimem-nav-item ' + (tab === item.id ? 'scimem-nav-active' : '')}>
            <span className="text-base leading-none">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <main className="scimem-content flex-1 px-4 py-4">
        {tab === 'capture' && (
          <section className="space-y-4">
            <div>
              <p className="scimem-eyebrow">BROWSER INGESTION</p>
              <h1 className="mt-1 text-lg font-semibold tracking-tight">Capture what matters</h1>
              <p className="mt-1 text-xs leading-5 text-zinc-500">Save the current page to your project memory. SCIMEM extracts readable content, indexes it, and keeps the source link.</p>
            </div>
            <div className="scimem-panel overflow-hidden">
              <div className="flex items-center gap-3 p-3.5">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-400/10 text-lg text-emerald-300">↗</div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-zinc-200">Current browser tab</p>
                  <p className="mt-0.5 truncate text-[11px] text-zinc-500">{pageData?.url ? shortHost(pageData.url) : 'Page details appear after capture'}</p>
                </div>
                {pageData?.url && <span className="scimem-chip">Ready</span>}
              </div>
              {pageData?.title && <div className="border-t border-white/[0.06] px-3.5 py-2.5 text-xs text-zinc-400">{pageData.title}</div>}
              <div className="grid grid-cols-2 gap-2 border-t border-white/[0.06] p-3">
                <button onClick={doCapture} disabled={capBusy} className="scimem-primary">
                  {capBusy ? 'Capturing…' : 'Capture page'} <span aria-hidden="true">↗</span>
                </button>
                <button onClick={doCaptureSelection} disabled={capBusy || !pageData?.selectedText?.trim()} className="scimem-secondary">
                  Capture selection
                </button>
              </div>
            </div>
            {pageData?.selectedText && (
              <div className="rounded-xl border border-sky-400/15 bg-sky-400/[0.05] p-3">
                <div className="flex items-center justify-between">
                  <p className="scimem-eyebrow text-sky-300">TEXT SELECTION DETECTED</p>
                  <span className="text-[10px] text-zinc-500">{pageData.selectedText.length.toLocaleString()} chars</span>
                </div>
                <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-xs leading-5 text-zinc-300">{pageData.selectedText}</p>
              </div>
            )}
            {capMsg && <Notice tone="error">{capMsg}</Notice>}
            {capResult && (
              <div className="scimem-panel p-3.5">
                <div className="flex items-center gap-2">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-400/10 text-xs text-emerald-300">✓</span>
                  <p className="text-xs font-semibold text-zinc-100">{capResult.duplicate ? 'Already in memory' : 'Capture saved'}</p>
                  <span className="ml-auto scimem-chip">{capResult.duplicate ? 'Duplicate' : 'Indexed'}</span>
                </div>
                <p className="mt-2 break-words text-sm font-medium text-zinc-200">{capResult.title ?? 'Captured source'}</p>
                <p className="mt-1 break-all text-[10px] text-zinc-500">{capResult.url ?? 'Selected text'}</p>
                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-3">
                  <Metric value={String(capResult.chunks ?? 0)} label="Chunks" />
                  <Metric value={(capResult.text_chars ?? 0).toLocaleString()} label="Characters" />
                  <Metric value={((capResult.latency_ms ?? 0) / 1000).toFixed(1) + 's'} label="Elapsed" />
                </div>
              </div>
            )}
            <div className="flex items-start gap-2 rounded-lg bg-white/[0.025] p-3 text-[10px] leading-4 text-zinc-600">
              <span className="text-emerald-400">i</span>
              <p>Some browser-internal pages and extension stores block page capture. Use Capture selection for a focused excerpt.</p>
            </div>
          </section>
        )}

        {tab === 'ask' && (
          <section className="space-y-4">
            <div>
              <p className="scimem-eyebrow">PROJECT RETRIEVAL</p>
              <h1 className="mt-1 text-lg font-semibold tracking-tight">Ask your memory</h1>
              <p className="mt-1 text-xs leading-5 text-zinc-500">Answers use evidence captured in the active project, with source links and conflict warnings.</p>
            </div>
            <div className="scimem-panel space-y-3 p-3.5">
              <label className="block">
                <span className="scimem-label">Your question</span>
                <textarea value={question} onChange={(event) => setQuestion(event.target.value)}
                  onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') void doAsk(); }}
                  placeholder="Why did we choose this database? What changed in the auth flow?" rows={4}
                  className="scimem-input mt-1.5 resize-y leading-5" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="scimem-label">Context budget</span>
                  <select value={budget} onChange={(event) => setBudget(Number(event.target.value))} className="scimem-input mt-1.5">
                    <option value={1000}>1,000 tokens</option>
                    <option value={2000}>2,000 tokens</option>
                    <option value={3000}>3,000 tokens</option>
                    <option value={4000}>4,000 tokens</option>
                    <option value={8000}>8,000 tokens</option>
                  </select>
                </label>
                <label className="block">
                  <span className="scimem-label">Historical cutoff</span>
                  <input type="datetime-local" value={asOf} onChange={(event) => setAsOf(event.target.value)} className="scimem-input mt-1.5" />
                </label>
              </div>
              <div className="flex items-center justify-between">
                <p className="text-[10px] text-zinc-600">{asOf ? 'Searching memory as it existed at the selected time.' : 'Searching current project memory.'}</p>
                {asOf && <button onClick={() => setAsOf('')} className="text-[10px] text-emerald-300 hover:text-emerald-200">Clear date</button>}
              </div>
              <button onClick={doAsk} disabled={askBusy || !question.trim()} className="scimem-primary w-full">
                {askBusy ? 'Retrieving evidence…' : 'Ask SCIMEM'} <span aria-hidden="true">→</span>
              </button>
            </div>
            {askNote && <Notice tone="warning">{askNote}</Notice>}
            {askResult?.budget && (
              <div className="grid grid-cols-3 gap-2">
                <MetricCard value={askResult.budget.saved_tokens.toLocaleString()} label="Tokens saved" />
                <MetricCard value={askResult.budget.compiled_tokens.toLocaleString()} label="Context tokens" />
                <MetricCard value={Math.round((askResult.budget.compression_ratio ?? 0) * 100) + '%'} label="Compression" />
              </div>
            )}
            {askResult?.conflicts && askResult.conflicts.length > 0 && (
              <div className="rounded-xl border border-rose-400/25 bg-rose-400/[0.06] p-3">
                <p className="text-xs font-semibold text-rose-300">Conflicting memory detected</p>
                {askResult.conflicts.map((item) => <p key={item.id} className="mt-1 text-[11px] leading-5 text-rose-100/80">{item.subjectKey ?? item.title}: {item.text}</p>)}
              </div>
            )}
            {answer && (
              <div className="scimem-panel p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="scimem-eyebrow">ANSWER</span>
                  <span className="text-[10px] text-zinc-600">{askResult?.latency_ms ? (askResult.latency_ms / 1000).toFixed(1) + 's' : ''}</span>
                </div>
                <div className="whitespace-pre-wrap text-xs leading-6 text-zinc-200">{answer}</div>
                {askResult?.task && <p className="mt-3 border-t border-white/[0.06] pt-2 text-[10px] text-zinc-600">Intent: {askResult.task.intent}</p>}
              </div>
            )}
            {askResult?.sources && askResult.sources.length > 0 && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="scimem-eyebrow">EVIDENCE</p>
                  <span className="text-[10px] text-zinc-600">{askResult.sources.length} sources</span>
                </div>
                <div className="space-y-2">
                  {askResult.sources.map((source) => (
                    <div key={source.id} className="scimem-panel p-3">
                      <div className="flex items-center gap-2">
                        <span className="scimem-chip">{source.ref}</span>
                        <span className="truncate text-[11px] font-medium text-zinc-200">{source.title ?? source.source_type ?? 'Source'}</span>
                        {source.status && <span className={'ml-auto shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] ' + statusClass(source.status)}>{source.status}</span>}
                      </div>
                      <p className="mt-2 text-[11px] leading-5 text-zinc-400">{source.snippet}</p>
                      {source.url && <a href={source.url} target="_blank" rel="noreferrer" className="mt-2 block truncate text-[10px] text-emerald-300 hover:text-emerald-200">{shortHost(source.url)} ↗</a>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {tab === 'memory' && (
          <section className="space-y-4">
            <div className="flex items-end justify-between">
              <div>
                <p className="scimem-eyebrow">KNOWLEDGE GRAPH</p>
                <h1 className="mt-1 text-lg font-semibold tracking-tight">Project memory</h1>
                <p className="mt-1 text-xs text-zinc-500">Decisions, conflicts, research, and source history.</p>
              </div>
              <button onClick={() => void loadMemory()} disabled={traceBusy} className="scimem-icon-button" title="Refresh memory">{traceBusy ? '…' : '↻'}</button>
            </div>
            {traceMsg && <Notice tone="error">{traceMsg}</Notice>}
            {traceBusy && !trace && <div className="scimem-panel p-4 text-xs text-zinc-500">Loading project memory…</div>}
            {trace && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <MetricCard value={String(trace.totals.knowledge)} label="Knowledge items" />
                  <MetricCard value={String(trace.totals.conflicts)} label="Conflicts" />
                  <MetricCard value={String(trace.totals.superseded)} label="Superseded" />
                </div>
                {trace.totals.conflicts > 0 && (
                  <div className="rounded-xl border border-rose-400/25 bg-rose-400/[0.06] p-3">
                    <p className="text-xs font-semibold text-rose-300">{trace.totals.conflicts} unresolved conflict(s)</p>
                    <p className="mt-1 text-[10px] leading-4 text-rose-100/70">SCIMEM keeps both claims visible instead of silently selecting one.</p>
                  </div>
                )}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="scimem-eyebrow">DECISIONS & FACTS</p>
                    <span className="text-[10px] text-zinc-600">{trace.knowledge.length} records</span>
                  </div>
                  {trace.knowledge.length === 0 ? (
                    <EmptyState title="No structured knowledge yet" body="Capture a conversation or note containing a durable decision. SCIMEM extracts it in the background." />
                  ) : (
                    <div className="space-y-2">
                      {trace.knowledge.map((item) => (
                        <article key={item.id} className="scimem-panel p-3">
                          <div className="flex items-center gap-2">
                            <span className="scimem-chip">{item.kind}</span>
                            <span className="truncate text-[10px] font-medium text-zinc-400">{item.subject_key ?? 'general'}</span>
                            <span className={'ml-auto shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] ' + statusClass(item.status)}>{item.status}</span>
                          </div>
                          <p className="mt-2 text-xs leading-5 text-zinc-200">{item.statement}</p>
                          <div className="mt-2 flex items-center justify-between text-[10px] text-zinc-600">
                            <span>{dateLabel(item.valid_from)}</span>
                            {item.superseded_at && <span>Replaced {dateLabel(item.superseded_at)}</span>}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <p className="scimem-eyebrow mb-2">RESEARCH PAGES</p>
                  {trace.research.length === 0 ? <EmptyState title="No research pages" body="Captured web pages will appear here with their freshness status." /> : (
                    <div className="space-y-2">
                      {trace.research.slice(0, 12).map((item) => (
                        <div key={item.id} className="scimem-panel flex items-start gap-2 p-3">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-zinc-200">{item.title ?? item.domain ?? shortHost(item.url)}</p>
                            <p className="mt-1 truncate text-[10px] text-zinc-600">{shortHost(item.url)} · {item.visit_count} visits</p>
                            <p className="mt-1 text-[10px] text-zinc-600">Last seen {dateLabel(item.last_seen)}</p>
                          </div>
                          <span className={'shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] ' + statusClass(item.status)}>{item.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <p className="scimem-eyebrow mb-2">RECENT CAPTURES</p>
                  <div className="space-y-2">
                    {trace.sources.slice(0, 8).map((source) => (
                      <div key={source.id} className="scimem-panel flex items-center gap-3 p-3">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/[0.04] text-xs text-zinc-400">↗</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs text-zinc-200">{source.title}</p>
                          <p className="mt-1 truncate text-[10px] text-zinc-600">{source.platform} · {source.chunks} chunks · {dateLabel(source.captured_at)}</p>
                        </div>
                        {source.url && <a href={source.url} target="_blank" rel="noreferrer" className="text-[10px] text-emerald-300">Open</a>}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {tab === 'export' && (
          <section className="space-y-4">
            <div>
              <p className="scimem-eyebrow">PORTABLE CONTEXT</p>
              <h1 className="mt-1 text-lg font-semibold tracking-tight">Take memory anywhere</h1>
              <p className="mt-1 text-xs leading-5 text-zinc-500">Build a compact brief or a full Markdown export. Drag a card into another AI chat to attach it as a project file.</p>
            </div>
            <DropCard icon="↯" label="Compressed analysis" hint="A concise brief with key facts, decisions, and source links." projectName={activeProject}
              text={analysis} busy={analysisBusy} error={analysisMsg} onBuild={doAnalyze} buildLabel="Build analysis" />
            <DropCard icon="◫" label="Full project context" hint="All captured source material with provenance links." projectName={activeProject}
              text={contextMd} busy={exportBusy} error={exportMsg} onBuild={doFetchContext}
              buildLabel="Build full context" {...(contextMd ? { onSave: () => doSaveContext(contextMd) } : {})} />
            <button onClick={doExportContext} disabled={exportBusy} className="scimem-secondary w-full">
              {exportBusy ? 'Preparing download…' : 'Download Markdown file ↓'}
            </button>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3 text-[10px] leading-5 text-zinc-600">
              Drag the dashed preview area on either card into ChatGPT, Claude, or Gemini. Copy remains available if a destination blocks file drops.
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-white/[0.07] px-4 py-2.5">
        <button onClick={() => setSettingsOpen((open) => !open)} className="flex w-full items-center justify-between text-[10px] text-zinc-600 hover:text-zinc-400">
          <span>SETTINGS · {session.email ?? 'Signed in'}</span><span>{settingsOpen ? '−' : '+'}</span>
        </button>
        {settingsOpen && (
          <div className="mt-2 flex gap-2">
            <input value={apiBase} onChange={(event) => setApiBase(event.target.value)} placeholder="http://localhost:3000" className="scimem-input min-w-0 flex-1 text-[11px]" />
            <button onClick={saveApiBase} className="scimem-secondary px-3">Save</button>
          </div>
        )}
      </footer>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="scimem-mark">S</span>
      <div>
        <div className="text-[13px] font-bold tracking-[0.2em] text-zinc-100">SCIMEM</div>
        <div className="mt-0.5 text-[8px] font-medium tracking-[0.19em] text-zinc-600">PROJECT MEMORY LAYER</div>
      </div>
    </div>
  );
}

function Metric({ value, label }: { value: string; label: string }) {
  return <div><p className="text-sm font-semibold tabular-nums text-zinc-200">{value}</p><p className="mt-0.5 text-[9px] uppercase tracking-wide text-zinc-600">{label}</p></div>;
}
function MetricCard({ value, label }: { value: string; label: string }) {
  return <div className="rounded-xl border border-white/[0.07] bg-white/[0.035] px-2.5 py-3"><p className="text-lg font-semibold tabular-nums text-zinc-100">{value}</p><p className="mt-0.5 text-[9px] uppercase tracking-wide text-zinc-600">{label}</p></div>;
}
function Notice({ children, tone }: { children: string; tone: 'error' | 'warning' }) {
  return <div role="status" className={'rounded-lg border p-3 text-xs leading-5 ' + (tone === 'error' ? 'border-rose-400/20 bg-rose-400/[0.06] text-rose-200' : 'border-amber-400/20 bg-amber-400/[0.06] text-amber-200')}>{children}</div>;
}
function EmptyState({ title, body }: { title: string; body: string }) {
  return <div className="rounded-xl border border-dashed border-white/10 px-3 py-5 text-center"><p className="text-xs font-medium text-zinc-400">{title}</p><p className="mx-auto mt-1 max-w-[250px] text-[10px] leading-4 text-zinc-600">{body}</p></div>;
}

function DropCard({
  icon, label, hint, projectName, text, busy, error, onBuild, buildLabel, onSave,
}: {
  icon: string; label: string; hint: string; projectName: string; text: string; busy: boolean;
  error: string | null; onBuild: () => void | Promise<unknown>; buildLabel?: string;
  onSave?: () => void | Promise<void>;
}) {
  const [copied, setCopied] = useState(false);
  const ready = text.trim().length > 0;
  const onDragStart = (event: DragEvent<HTMLDivElement>) => setContextDragData(event.dataTransfer, text, projectName);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { setCopied(false); }
  };

  return (
    <article className="scimem-panel p-3.5">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-400/10 text-lg text-emerald-300">{icon}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xs font-semibold text-zinc-100">{label}</h2>
          <p className="mt-1 text-[10px] leading-4 text-zinc-500">{hint}</p>
        </div>
        {ready && <span className="scimem-chip">Ready</span>}
      </div>
      <button onClick={onBuild} disabled={busy} className="scimem-secondary mt-3 w-full">
        {busy ? 'Building…' : buildLabel ?? 'Build context'}
      </button>
      {error && <p className="mt-2 text-[10px] leading-4 text-amber-300">{error}</p>}
      <div draggable={ready} onDragStart={onDragStart}
        title={ready ? 'Drag to attach ' + contextFilename(projectName) : 'Build this card first'}
        className={'mt-3 max-h-36 overflow-y-auto whitespace-pre-wrap rounded-lg border border-dashed p-3 text-[10px] leading-5 ' +
          (ready ? 'scimem-drag-ready cursor-grab text-zinc-300 active:cursor-grabbing' : 'border-white/[0.06] bg-black/10 text-zinc-600')}>
        {ready ? text.slice(0, 900) + (text.length > 900 ? '\n…' : '') : busy ? 'Preparing project context…' : 'Your context preview will appear here.'}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[9px] text-zinc-600">{ready ? contextFilename(projectName) : 'Markdown context'}</span>
        <div className="flex gap-2">
          {ready && <button onClick={copy} className="text-[10px] text-zinc-400 hover:text-white">{copied ? 'Copied' : 'Copy'}</button>}
          {onSave && <button onClick={onSave} className="text-[10px] text-emerald-300 hover:text-emerald-200">Save .md</button>}
        </div>
      </div>
    </article>
  );
}
