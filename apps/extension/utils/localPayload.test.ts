import { describe, expect, it } from 'vitest';
import { buildLocalCapturePayload } from './localPayload.js';

describe('local extension capture payload', () => {
  it('accepts complete text fallback when sanitized markup was larger than the transport limit',()=>{
    const payload=buildLocalCapturePayload({url:'https://example.org/guide',title:'Guide',html:'',content:'Part A\\nPart B - TAIL-MARKER-SEARCH',selectedText:''},false,'QA');
    expect(payload.content).toContain('TAIL-MARKER-SEARCH');
    expect(payload.html).toBeUndefined();
  });
  it('sends the rendered HTML snapshot, canonical metadata and original URL for server-side scraping', () => {
    const payload = buildLocalCapturePayload({
      url: 'https://en.wikipedia.org/wiki/OpenCV',
      title: '  OpenCV  ',
      html: '<article><p>Open source computer vision</p></article>',
      selectedText: '',
      metadata: {
        canonicalUrl: 'https://en.wikipedia.org/wiki/OpenCV',
        description: 'Computer vision library',
        author: 'Wikipedia contributors',
        siteName: 'Wikipedia',
        language: 'en',
      },
    }, false, 'Study');
    expect(payload.project).toBe('Study');
    expect(payload.url).toBe('https://en.wikipedia.org/wiki/OpenCV');
    expect(payload.title).toBe('OpenCV');
    expect(payload.html).toContain('<article>');
    expect(payload.metadata).toEqual(expect.objectContaining({ siteName: 'Wikipedia', language: 'en' }));
    expect(payload.content).toBeUndefined();
  });

  it('sends only selected text in selection mode', () => {
    const payload = buildLocalCapturePayload({
      url: 'https://example.org/x',
      title: 'Paper',
      html: '<article>Entire page</article>',
      selectedText: 'Only the selected paragraph.',
    }, true, 'Study');
    expect(payload.content).toBe('Only the selected paragraph.');
    expect(payload.html).toBeUndefined();
    expect(payload.platform).toBe('browser-extension');
  });

  it('rejects protected URLs, empty captures and missing projects', () => {
    expect(() => buildLocalCapturePayload({
      url: 'chrome://settings', title: 'Settings', html: '<p>Blocked</p>', selectedText: '',
    }, false, 'Code')).toThrow(/HTTP\(S\)/);
    expect(() => buildLocalCapturePayload({
      url: 'https://a', title: 'A', html: '', selectedText: '',
    }, false, 'Code')).toThrow(/No readable page content/);
    expect(() => buildLocalCapturePayload({
      url: 'https://a', title: 'A', html: '', selectedText: 'selected',
    }, true, ' ')).toThrow(/project name/);
  });
});
