import type { Metadata } from 'next';
import Link from 'next/link';
import { Arrow } from '@/components/brand';

export const metadata: Metadata = { title: 'Architecture', description: 'How SCIMEM connects local SQLite project memory, FTS5 retrieval, MCP agents, browser capture and optional semantic search.' };

const layers = [
  { label: 'CAPTURE', title: 'Browser extension · CLI · Dashboard', body: 'User-approved rendered webpages, notes and code files become saved original sources.' },
  { label: 'STORE', title: 'SQLite · FTS5 · Source provenance', body: 'Persistent original text, ~1,000-character chunks, project isolation, timestamps and URLs.' },
  { label: 'RETRIEVE', title: 'BM25 · Query normalization · Optional vectors', body: 'Lexical ranking, name matching, optional NVIDIA embeddings and hybrid result fusion.' },
  { label: 'BRIDGE', title: 'Authenticated local MCP server', body: 'JSON-RPC over stdio, per-client pairing, project sessions and cited context packs.' },
  { label: 'REASON', title: 'Your selected AI coding model', body: 'OpenCode, Codex or Claude Code interprets the evidence and generates an answer or code.' },
];

export default function ArchitecturePage() {
  return <>
    <section className="page-hero"><div className="container"><span className="section-kicker">UNDER THE HOOD</span><h1>Memory is the system.<br/><span className="text-accent">The model is your choice.</span></h1><p>SCIMEM separates persistent project knowledge from AI reasoning. The public website stays on Vercel; the actual memory stack runs locally.</p></div></section>
    <div className="container page-main">
      <section className="page-section"><h2>One local memory, multiple interfaces.</h2><p>Capture information once. Search it locally. Share relevant evidence with any paired, project-connected MCP client. No central SCIMEM cloud database is required.</p>
        <div className="arch-diagram">{layers.map((layer, i) => <div key={layer.label}><div className="arch-layer"><span>{layer.label}</span><div><strong>{layer.title}</strong><p>{layer.body}</p></div></div>{i < layers.length - 1 ? <div className="arch-arrow" aria-hidden="true">↓</div> : null}</div>)}</div>
      </section>
      <section className="page-section"><span className="section-kicker">THE THREE BOUNDARIES</span><h2>Clear responsibilities. Better portability.</h2>
        <div className="arch-cards">
          <article className="arch-card"><div className="feature-icon">◈</div><h3>Data plane</h3><p>SQLite persists project sources, chunks, URLs and optional vectors on the user&apos;s computer. Capture and keyword search work without external AI APIs.</p></article>
          <article className="arch-card"><div className="feature-icon">⌘</div><h3>Tool plane</h3><p>MCP exposes authorized capture and retrieval tools. The local HTTP API serves the dashboard and Chrome extension. Both reach the same store.</p></article>
          <article className="arch-card"><div className="feature-icon">↗</div><h3>Model plane</h3><p>The agent&apos;s selected LLM generates answers and code. Optional NVIDIA, Groq and OpenRouter services are separate, opt-in retrieval or synthesis features.</p></article>
        </div>
      </section>
      <section className="page-section"><h2>How an MCP answer is built.</h2><p>The AI client requests scimem_get_context. SCIMEM validates its paired identity and active project, searches SQLite FTS5, ranks and filters passages, compiles citations within a context budget and returns structured MCP tool content. The client&apos;s model then reasons over the evidence.</p>
        <div className="notice"><strong>OpenCode distinction:</strong> SCIMEM&apos;s native OpenCode plugin performs a real internal MCP retrieval before each new question. Generic MCP hosts decide when to invoke tools; Codex and Claude Code use the standard MCP integration and installed memory guidance.</div>
      </section>
      <div className="page-bottom-cta"><div><h3>Explore the tool interface.</h3><p>See every step for connecting and using the MCP server.</p></div><Link href="/docs/mcp-reference/" className="button button-solid">MCP documentation <Arrow/></Link></div>
    </div>
  </>;
}
