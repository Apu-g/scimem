import { describe, expect, it } from 'vitest';
import { extractReadablePage, detectPlatform } from './scraper.js';

describe('SCIMEM browser page scraper', () => {
  it('stores all article sections, including appendix after first article',async()=>{
    const html='<html><body><main><article><h2>Installation</h2><p>'+('Use the CSI camera cable and connect the board. '.repeat(8))+'</p></article><article><h2>Verification</h2><p>'+('Run rpicam-hello --list-cameras. '.repeat(8))+'</p></article><section><h2>Appendix</h2><p>CHECK-TAIL-RETRIEVAL</p></section></main></body></html>';
    const page=await extractReadablePage(html,'https://example.org/multi');
    expect(page.content).toContain('Installation');
    expect(page.content).toContain('Verification');
    expect(page.content).toContain('CHECK-TAIL-RETRIEVAL');
  });
  it('extracts Wikipedia article text, headings, tables and metadata while dropping page chrome', async () => {
    const html = `<!doctype html><html lang="en"><head>
      <title>OpenCV - Wikipedia</title>
      <link rel="canonical" href="https://en.wikipedia.org/wiki/OpenCV">
      <meta property="og:description" content="Open source computer vision">
      <meta property="og:site_name" content="Wikipedia">
      <meta name="author" content="Wikipedia contributors">
      <meta property="article:published_time" content="2026-01-01">
    </head><body><nav>Navigation menu and unrelated links</nav>
      <main id="content"><div id="mw-content-text"><div class="mw-parser-output">
        <div class="hatnote">For other uses see CV.</div>
        <h1>OpenCV</h1><p><b>OpenCV</b> is an open-source computer vision and machine learning software library.</p>
        <h2>History</h2><p>It was built to provide a common infrastructure for computer vision applications.</p>
        <span class="mw-editsection">Edit</span><sup class="reference">[1]</sup>
        <table><tr><th>Language</th><th>Support</th></tr><tr><td>C++</td><td>Yes</td></tr></table>
      </div></div></main><footer>Privacy policy and cookie settings</footer>
    </body></html>`;
    const page = await extractReadablePage(html, 'https://en.wikipedia.org/wiki/OpenCV');
    expect(page.title).toBe('OpenCV');
    expect(page.content).toContain('OpenCV is an open-source computer vision');
    expect(page.content).toContain('History');
    expect(page.content).toContain('C++ | Yes');
    expect(page.content).not.toContain('Navigation menu');
    expect(page.content).not.toContain('Privacy policy');
    expect(page.content).not.toContain('Edit');
    expect(page.metadata.description).toBe('Open source computer vision');
    expect(page.metadata.siteName).toBe('Wikipedia');
    expect(page.metadata.author).toBe('Wikipedia contributors');
    expect(page.metadata.publishedAt).toBe('2026-01-01');
    expect(page.metadata.canonicalUrl).toBe('https://en.wikipedia.org/wiki/OpenCV');
  });

  it('selects the main article instead of the longest navigation/sidebar blob', async () => {
    const html = `<html><head><title>Example research</title></head><body>
      <nav>${'Unrelated navigation item '.repeat(80)}</nav>
      <article><h1>Research result</h1><p>${'The article explains an important engineering result. '.repeat(12)}</p>
      <a href="/reference">Reference</a></article>
      <aside>${'Related article recommendation '.repeat(80)}</aside>
      <footer>Footer content</footer>
    </body></html>`;
    const page = await extractReadablePage(html, 'https://example.com/research');
    expect(page.content).toContain('important engineering result');
    expect(page.content).toContain('https://example.com/reference');
    expect(page.content).not.toContain('Related article recommendation');
    expect(page.content).not.toContain('Unrelated navigation item');
  });

  it('keeps roles for ChatGPT messages and avoids capturing action controls', async () => {
    const html = `<html><head><title>Conversation</title></head><body>
      <nav>New chat Settings</nav>
      <div data-message-author-role="user"><p>Explain the difference between TCP and UDP in a concise way.</p></div>
      <div data-message-author-role="assistant"><p>TCP is connection-oriented and UDP is connectionless.</p><button>Copy message</button></div>
    </body></html>`;
    const page = await extractReadablePage(html, 'https://chatgpt.com/c/123');
    expect(page.platform).toBe('chatgpt');
    expect(page.content).toContain('[user]');
    expect(page.content).toContain('[assistant]');
    expect(page.content).toContain('TCP is connection-oriented');
    expect(page.content).not.toContain('Copy message');
  });

  it('extracts Claude and Gemini conversation containers', async () => {
    const claude = await extractReadablePage('<html><body><div role="article"><p>Claude response content is long enough to retain as a useful saved conversation.</p></div></body></html>', 'https://claude.ai/chat/1');
    const gemini = await extractReadablePage('<html><body><div class="conversation-container"><div class="model-response">Gemini response content is long enough to retain as a useful saved conversation.</div></div></body></html>', 'https://gemini.google.com/app/1');
    expect(claude.platform).toBe('claude');
    expect(claude.content).toContain('Claude response content');
    expect(gemini.platform).toBe('gemini');
    expect(gemini.content).toContain('Gemini response content');
  });

  it('ignores scripts, styles and JSON-LD bodies in readable content while extracting JSON-LD metadata', async () => {
    const html = `<html><head><script type="application/ld+json">{"@type":"Article","headline":"Structured headline","datePublished":"2026-02-03","author":{"name":"Ada Lovelace"}}</script><style>.hidden{display:none}</style></head><body><article><p>${'A useful paragraph about engineering research. '.repeat(8)}</p><script>window.secret='DO_NOT_CAPTURE';</script></article></body></html>`;
    const page = await extractReadablePage(html, 'https://example.com/article');
    expect(page.title).toBe('Structured headline');
    expect(page.metadata.author).toBe('Ada Lovelace');
    expect(page.metadata.publishedAt).toBe('2026-02-03');
    expect(page.content).not.toContain('DO_NOT_CAPTURE');
    expect(page.content).not.toContain('hidden');
  });

  it('uses the Defuddle extraction fallback for generic publisher layouts and keeps their metadata', async () => {
    const article = 'This is the main body of a long-form research article. It contains substantive facts, explanations, and examples that should be retained by the page extraction pipeline. '.repeat(8);
    const html = `<!doctype html><html lang="en"><head>
      <title>Research article</title>
      <meta property="og:title" content="Research article title">
      <meta name="author" content="Research author">
      <meta property="og:site_name" content="Research Journal">
      <meta name="description" content="A useful research article">
    </head><body>
      <div class="site-header">UNWANTED SITE HEADER ${'Menu item '.repeat(30)}</div>
      <div class="advertisement">UNWANTED ADVERTISEMENT ${'Sponsored content '.repeat(20)}</div>
      <div class="article-container"><div class="text-region">
        <h1>Research article title</h1><p>${article}</p>
        <h2>Conclusion</h2><p>${'The conclusion summarizes the important results and implications. '.repeat(5)}</p>
      </div></div>
      <div class="site-footer">UNWANTED FOOTER ${'Footer links '.repeat(20)}</div>
    </body></html>`;
    const page = await extractReadablePage(html, 'https://research.example.org/paper/42');
    expect(page.content).toContain('main body of a long-form research article');
    expect(page.content).toContain('Conclusion');
    expect(page.content).not.toContain('UNWANTED SITE HEADER');
    expect(page.content).not.toContain('UNWANTED ADVERTISEMENT');
    expect(page.content).not.toContain('UNWANTED FOOTER');
    expect(page.metadata.author).toBe('Research author');
    expect(page.metadata.siteName).toBe('Research Journal');
  });

  it('rejects protected and malformed URLs and oversized HTML', async () => {
    await expect(extractReadablePage('<p>text</p>', 'chrome://extensions')).rejects.toThrow(/HTTP\(S\)/);
    await expect(extractReadablePage('<p>text</p>', 'not a URL')).rejects.toThrow(/valid HTTP/);
    await expect(extractReadablePage('x'.repeat(1_100_000), 'https://example.com')).rejects.toThrow(/HTML snapshot exceeds/);
  });

  it('detects known source platforms', () => {
    expect(detectPlatform('https://en.wikipedia.org/wiki/Test')).toBe('wikipedia');
    expect(detectPlatform('https://chatgpt.com/c/1')).toBe('chatgpt');
    expect(detectPlatform('https://example.com')).toBe('web');
  });
});
