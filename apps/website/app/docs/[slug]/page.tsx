import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Arrow } from '@/components/brand';
import { CopyCode } from '@/components/copy-code';
import { guideById, guides, guideGroups } from '@/lib/content';

export function generateStaticParams() {
  return guides.map(guide => ({ slug: guide.id }));
}

export async function generateMetadata({ params }: { params: Promise<{slug:string}> }): Promise<Metadata> {
  const { slug } = await params;
  const guide = guideById(slug);
  return guide ? { title: guide.title, description: guide.summary } : { title: 'Guide not found' };
}

export default async function GuidePage({ params }: { params: Promise<{slug:string}> }) {
  const { slug } = await params;
  const guide = guideById(slug);
  if (!guide) notFound();
  const index = guides.findIndex(item => item.id === slug);
  const next = guides[index + 1];
  const prev = guides[index - 1];
  return <div className="container page-main docs-layout">
    <aside className="docs-sidebar" aria-label="Documentation navigation">
      {guideGroups.map(group => <section key={group.title}><h2>{group.title}</h2>{guides.filter(item => item.category === group.title).map(item => <Link href={`/docs/${item.id}/`} key={item.id} className={item.id === slug ? 'active' : ''} aria-current={item.id === slug ? 'page' : undefined}>{item.title}</Link>)}</section>)}
    </aside>
    <article className="docs-article">
      <div className="breadcrumb"><Link href="/docs/">Documentation</Link><span>/</span><span>{guide.category}</span></div>
      <div className="docs-meta"><span>{guide.category}</span><span>•</span><span>{guide.readTime} read</span></div>
      <h1>{guide.title}</h1><p className="docs-lede">{guide.summary}</p>
      {guide.sections.map((section, i) => <section className="docs-section" key={section.title} id={`step-${i+1}`}>
        <h2>{section.title}</h2><p>{section.body}</p>
        {section.code ? <CopyCode code={section.code} title="terminal / agent prompt"/> : null}
        {section.note ? <div className="notice"><strong>Note:</strong> {section.note}</div> : null}
      </section>)}
      <div className="docs-next"><div>{prev ? <Link href={`/docs/${prev.id}/`}>← {prev.title}</Link> : <Link href="/docs/">← All guides</Link>}</div><div>{next ? <Link href={`/docs/${next.id}/`}>{next.title} <Arrow/></Link> : <Link href="/download/">Get SCIMEM <Arrow/></Link>}</div></div>
    </article>
  </div>;
}
