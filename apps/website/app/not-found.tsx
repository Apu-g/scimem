import Link from 'next/link';
import { Arrow } from '@/components/brand';

export default function NotFound() {
  return <section className="page-hero" style={{minHeight:500}}><div className="container"><span className="section-kicker">404 / CONTEXT NOT FOUND</span><h1>We lost the page.<br/><span className="text-accent">Not your memory.</span></h1><p>This route does not exist. Head back to the SCIMEM site or browse the documentation.</p><div className="page-actions"><Link href="/" className="button button-solid button-lg">Back home <Arrow/></Link><Link href="/docs/" className="button button-outline button-lg">Read the docs <Arrow/></Link></div></div></section>;
}
