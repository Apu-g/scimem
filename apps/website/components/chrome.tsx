import Link from 'next/link';
import { Arrow, Brand } from './brand';

const links = [
  { label: 'Why SCIMEM', href: '/#why' },
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'Architecture', href: '/architecture/' },
  { label: 'Docs', href: '/docs/' },
];

export function Header() {
  return <header className="site-header">
    <div className="container header-inner">
      <Brand/>
      <nav className="desktop-nav" aria-label="Main navigation">
        {links.map(item => <Link key={item.href} href={item.href}>{item.label}</Link>)}
      </nav>
      <Link href="/download/" className="button button-sm button-solid header-cta">Get SCIMEM <Arrow diagonal/></Link>
      <details className="mobile-menu">
        <summary aria-label="Open navigation"><span/><span/><span/></summary>
        <nav aria-label="Mobile navigation">
          {links.map(item => <Link key={item.href} href={item.href}>{item.label}</Link>)}
          <Link href="/download/">Download SCIMEM</Link>
        </nav>
      </details>
    </div>
  </header>;
}

export function Footer() {
  return <footer className="site-footer">
    <div className="container footer-top">
      <div>
        <Brand/>
        <p>Your project remembers.<br/>Your tools keep moving.</p>
      </div>
      <div className="footer-links">
        <div><strong>Product</strong><Link href="/download/">Downloads</Link><Link href="/architecture/">Architecture</Link><Link href="/privacy/">Privacy</Link></div>
        <div><strong>Learn</strong><Link href="/docs/">Documentation</Link><Link href="/docs/opencode/">OpenCode</Link><Link href="/docs/codex/">Codex</Link><Link href="/docs/claude/">Claude Code</Link></div>
        <div><strong>Connect</strong><a href="https://github.com/Apu-g/scimem" target="_blank" rel="noopener noreferrer">GitHub <Arrow diagonal/></a><a href="http://127.0.0.1:4318/" title="Requires SCIMEM installed and running">Local dashboard <Arrow diagonal/></a></div>
      </div>
    </div>
    <div className="container footer-bottom"><span>© {new Date().getUTCFullYear()} SCIMEM. Built for continuity.</span><span>Local-first by design. The public site never stores your project memory.</span></div>
  </footer>;
}
