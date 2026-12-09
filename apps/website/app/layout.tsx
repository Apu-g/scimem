import type { Metadata, Viewport } from 'next';
import { Header, Footer } from '@/components/chrome';
import './globals.css';

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL
  ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3005');

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: { default: 'SCIMEM — Memory for every AI agent', template: '%s | SCIMEM' },
  description: 'Capture project knowledge once. Retrieve cited context from OpenCode, Codex, Claude Code and other MCP agents. Local-first SQLite memory, browser capture, and portable handoffs.',
  applicationName: 'SCIMEM',
  keywords: ['MCP', 'developer memory', 'OpenCode', 'Codex', 'Claude Code', 'SQLite', 'RAG', 'AI context'],
  openGraph: {
    type: 'website',
    title: 'SCIMEM — Your project remembers.',
    description: 'The local-first memory layer for the AI tools you already use.',
    images: [{ url: '/social-card.svg', width: 1200, height: 630, alt: 'SCIMEM — Your project remembers' }],
  },
  icons: { icon: '/favicon.svg' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#07121b' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><div className="site-shell"><Header/><main id="main">{children}</main><Footer/></div></body></html>;
}
