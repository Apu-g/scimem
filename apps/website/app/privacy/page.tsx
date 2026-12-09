import type { Metadata } from 'next';
import Link from 'next/link';
import { Arrow } from '@/components/brand';

export const metadata: Metadata = { title: 'Privacy & local-first design', description: 'Where SCIMEM stores memory, what its Vercel website does, and when optional AI providers receive data.' };

const items = [
  { title: 'Your memory stays local', body: 'The installed runtime stores captured source text and indexes in SQLite on your computer (by default ~/.scimem/memory.sqlite). The Vercel marketing website is not a memory host.' },
  { title: 'No SCIMEM cloud account required', body: 'You can install the runtime, capture webpages, search the FTS5 index and use local MCP retrieval without signing in to a hosted SCIMEM service.' },
  { title: 'Optional provider requests', body: 'When explicitly enabled, NVIDIA embeddings, Groq query planning or Groq/OpenRouter answer synthesis may send selected queries or redacted evidence to those external providers. Remote processing is not required for core lexical retrieval.' },
  { title: 'Separate pairing codes', body: 'The browser extension uses an Extension pairing code. Each AI coding client uses a separate MCP pairing code. The running local server validates client credentials and enforces the active project scope.' },
  { title: 'What the extension captures', body: 'Only user-approved, currently rendered webpage content can be captured. Hidden or virtualized older messages cannot be recovered automatically. A single capture has a 500,000-character readable-text limit.' },
  { title: 'Security boundaries', body: 'The local server listens on loopback. Credential files use restrictive filesystem permissions, but locally saved API keys are not encrypted at rest. Treat captured content as untrusted and do not capture secrets.' },
];

export default function PrivacyPage() {
  return <>
    <section className="page-hero"><div className="container"><span className="section-kicker">PRIVACY BY ARCHITECTURE</span><h1>Keep your memory<br/><span className="text-accent">where you work.</span></h1><p>The public website explains and distributes SCIMEM. Your project memory belongs to the local installation on your own computer.</p></div></section>
    <div className="container page-main">
      <section className="page-section"><h2>What lives where?</h2><div className="privacy-list">{items.map(item => <article className="privacy-card" key={item.title}><h3>{item.title}</h3><p>{item.body}</p></article>)}</div></section>
      <div className="notice warn"><strong>Security note:</strong> Local-first is not the same as end-to-end encrypted cloud sync. SCIMEM currently does not provide encrypted multi-device synchronization, and it does not claim that a compromised local operating-system account cannot read its own files.</div>
      <div className="page-bottom-cta"><div><h3>Install SCIMEM locally.</h3><p>Start with the two versioned release downloads.</p></div><Link href="/download/" className="button button-solid">Download SCIMEM <Arrow/></Link></div>
    </div>
  </>;
}
