import type { Metadata } from 'next';
import Link from 'next/link';
import { Arrow } from '@/components/brand';
import { guides, guideGroups } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Documentation',
  description: 'SCIMEM setup guides for the local runtime, Chrome extension, OpenCode, Codex, Claude Code, MCP tools, code generation and context handoffs.',
};

export default function DocsIndex() {
  return <>
    <section className="page-hero"><div className="container"><span className="section-kicker">THE SCIMEM FIELD GUIDE</span><h1>Everything you need<br/>to <span className="text-accent">stay in context.</span></h1><p>From a fresh install to context-aware code generation. Practical steps, real commands and no separate MCP download.</p><div className="page-actions"><Link href="/docs/install/" className="button button-solid button-lg">Start with installation <Arrow/></Link><Link href="/download/" className="button button-outline button-lg">Get the downloads <Arrow diagonal/></Link></div></div></section>
    <div className="container page-main">
      {guideGroups.map(group => <section className="docs-group" key={group.title}><h2>{group.title}</h2><p>{group.description}</p><div className="docs-index-grid">{guides.filter(guide => guide.category === group.title).map(guide => <Link href={`/docs/${guide.id}/`} className="doc-link" key={guide.id}><span><strong>{guide.title}</strong><small>{guide.readTime}</small></span><p>{guide.summary}</p></Link>)}</div></section>)}
    </div>
  </>;
}
