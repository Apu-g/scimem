import * as cheerio from 'cheerio';
import { Defuddle } from 'defuddle/node';
import { parseHTML } from 'linkedom';

export interface ScrapedPageMetadata {
  canonicalUrl?: string;
  description?: string;
  author?: string;
  publishedAt?: string;
  siteName?: string;
  language?: string;
  keywords?: string[];
}
export interface ScrapedPage {
  url: string;
  title: string;
  platform: string;
  content: string;
  metadata: ScrapedPageMetadata;
  wordCount: number;
  readingMinutes: number;
}
export type ScrapeHints = Partial<Pick<ScrapedPage, 'title' | 'platform'>> & ScrapedPageMetadata;

const MAX_HTML_CHARS = 1_050_000;
const MAX_TEXT_CHARS = 500_000;
const SKIP_TAGS = new Set([
  'script', 'style', 'noscript', 'svg', 'head', 'iframe', 'form', 'button',
  'nav', 'footer', 'aside', 'canvas', 'video', 'audio', 'link', 'meta',
  'dialog', 'input', 'select', 'textarea', 'template',
]);
const BLOCK_TAGS = new Set([
  'address', 'article', 'blockquote', 'dd', 'div', 'dl', 'dt', 'fieldset',
  'figcaption', 'figure', 'hgroup', 'hr', 'main', 'ol', 'p', 'pre', 'section',
  'ul', 'header', 'footer', 'table', 'thead', 'tbody', 'tfoot',
]);
const WIKI_NOISE = [
  '.mw-editsection', '.reference', '.mw-references-wrap', '.navbox', '.hatnote',
  '.mw-jump-link', '.noprint', '.catlinks', '.printfooter', '.mw-empty-elt',
  '.ambox', '.box-More_citations_needed', '.mw-hidden-catlinks',
].join(',');

type HtmlNode = {
  type?: string;
  name?: string;
  data?: string;
  children?: HtmlNode[];
  attribs?: Record<string, string>;
};

function safeHttpUrl(raw: string | undefined, base?: string): string | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const parsed = base ? new URL(raw.trim(), base) : new URL(raw.trim());
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.username || parsed.password) return undefined;
    return parsed.href;
  } catch {
    return undefined;
  }
}

export function detectPlatform(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (/claude\.ai$/.test(host)) return 'claude';
    if (/chatgpt\.com$|chat\.openai\.com$/.test(host)) return 'chatgpt';
    if (/gemini\.google\.com$/.test(host)) return 'gemini';
    if (/perplexity\.ai$/.test(host)) return 'perplexity';
    if (/wikipedia\.org$/.test(host)) return 'wikipedia';
    return 'web';
  } catch {
    return 'web';
  }
}

function compactText(value: string): string {
  return value
    .replace(/\u00a0/g, ' ')
    .replace(/[\t\f\v ]+/g, ' ')
    .split('\n')
    .map(line => line.trim())
    .reduce<string[]>((lines, line) => {
      if (!line) {
        if (lines.length && lines[lines.length - 1] !== '') lines.push('');
      } else {
        lines.push(line);
      }
      return lines;
    }, [])
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function renderNode(node: HtmlNode, baseUrl: string, inPre = false): string {
  if (node.type === 'text') {
    const text = node.data ?? '';
    return inPre ? text.replace(/\r/g, '') : text.replace(/\s+/g, ' ');
  }
  if (node.type === 'comment' || !node.type) return '';
  const name = (node.name ?? '').toLowerCase();
  if (SKIP_TAGS.has(name)) return '';
  const children = (node.children ?? []).map(child => renderNode(child, baseUrl, inPre || name === 'pre')).join('');
  if (name === 'br' || name === 'hr') return '\n';
  if (name === 'pre') {
    const code = children.trim();
    return code ? '\n\n```\n' + code + '\n```\n\n' : '';
  }
  if (name === 'code' && !inPre) {
    const code = children.trim();
    return code ? '`' + code + '`' : '';
  }
  if (name === 'a') {
    const label = children.trim();
    const href = safeHttpUrl(node.attribs?.href, baseUrl);
    return label && href && href !== baseUrl && !label.includes(href) ? label + ' (' + href + ')' : children;
  }
  if (name === 'img') {
    const alt = node.attribs?.alt?.trim();
    return alt ? '[Image: ' + alt.slice(0, 240) + ']' : '';
  }
  if (name === 'li') return '\n- ' + children.trim() + '\n';
  if (name === 'tr') {
    const cells = (node.children ?? [])
      .filter(child => child.name === 'td' || child.name === 'th')
      .map(child => renderNode(child, baseUrl).trim())
      .filter(Boolean);
    return cells.length ? '\n' + cells.join(' | ') + '\n' : '';
  }
  if (name === 'td' || name === 'th') return children.trim() ? ' ' + children.trim() + ' ' : '';
  if (/^h[1-6]$/.test(name)) return '\n\n' + '#'.repeat(Number(name[1])) + ' ' + children.trim() + '\n\n';
  if (name === 'blockquote') return '\n\n> ' + children.trim().replace(/\n/g, '\n> ') + '\n\n';
  if (BLOCK_TAGS.has(name)) return '\n\n' + children + '\n\n';
  return children;
}

function textFor($: cheerio.CheerioAPI, element: HtmlNode | undefined, url: string): string {
  return element ? compactText(renderNode(element, url)) : '';
}

function meta($: cheerio.CheerioAPI, selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const value = $(selector).first().attr('content')?.trim();
    if (value) return value.slice(0, 2_000);
  }
  return undefined;
}

function authorFromJsonLd(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim().slice(0, 300) || undefined;
  if (Array.isArray(value)) return value.map(authorFromJsonLd).filter(Boolean).join(', ').slice(0, 300) || undefined;
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    if (typeof object.name === 'string') return object.name.trim().slice(0, 300);
  }
  return undefined;
}

function readJsonLd($: cheerio.CheerioAPI): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  $('script[type="application/ld+json"]').each((_, element) => {
    const raw = $(element).text().trim();
    if (!raw || raw.length > 100_000) return;
    try {
      const value: unknown = JSON.parse(raw);
      const visit = (entry: unknown) => {
        if (Array.isArray(entry)) {
          entry.forEach(visit);
        } else if (entry && typeof entry === 'object') {
          const object = entry as Record<string, unknown>;
          found.push(object);
          if (object['@graph']) visit(object['@graph']);
        }
      };
      visit(value);
    } catch {
      // Malformed publisher metadata is ignored; page text remains usable.
    }
  });
  return found;
}

function extractMetadata($: cheerio.CheerioAPI, url: string, hints: ScrapeHints): ScrapedPageMetadata {
  const structured = readJsonLd($);
  const article = structured.find(item => {
    const type = item['@type'];
    return (Array.isArray(type) ? type : [type]).some(value =>
      typeof value === 'string' && /article|webpage|report|blogposting/i.test(value),
    );
  }) ?? structured[0] ?? {};
  const canonicalRaw = $('link[rel="canonical"]').first().attr('href')
    ?? $('meta[property="og:url"]').first().attr('content');
  const publishedRaw = meta($, [
    'meta[property="article:published_time"]',
    'meta[name="datePublished"]',
    'meta[itemprop="datePublished"]',
  ]) ?? $('time[datetime]').first().attr('datetime');
  const keywordRaw = meta($, ['meta[name="keywords"]']);
  const canonicalUrl = safeHttpUrl(hints.canonicalUrl ?? canonicalRaw, url);
  const metadata: ScrapedPageMetadata = {
    ...(canonicalUrl ? { canonicalUrl } : {}),
    ...(hints.description?.trim() || meta($, ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]'])
      ? { description: (hints.description?.trim() || meta($, ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']))!.slice(0, 2_000) }
      : {}),
    ...(hints.author?.trim() || meta($, ['meta[name="author"]', 'meta[property="article:author"]']) || authorFromJsonLd(article.author)
      ? { author: (hints.author?.trim() || meta($, ['meta[name="author"]', 'meta[property="article:author"]']) || authorFromJsonLd(article.author))!.slice(0, 300) }
      : {}),
    ...(hints.publishedAt?.trim() || publishedRaw || (typeof article.datePublished === 'string' ? article.datePublished : undefined)
      ? { publishedAt: (hints.publishedAt?.trim() || publishedRaw || String(article.datePublished)).slice(0, 100) }
      : {}),
    ...(hints.siteName?.trim() || meta($, ['meta[property="og:site_name"]'])
      ? { siteName: (hints.siteName?.trim() || meta($, ['meta[property="og:site_name"]']))!.slice(0, 300) }
      : {}),
    ...(hints.language?.trim() || $('html').first().attr('lang')
      ? { language: (hints.language?.trim() || $('html').first().attr('lang'))!.slice(0, 40) }
      : {}),
    ...(hints.keywords?.length || keywordRaw
      ? { keywords: (hints.keywords?.length ? hints.keywords : keywordRaw!.split(',')).map(word => word.trim()).filter(Boolean).slice(0, 30) }
      : {}),
  };
  return metadata;
}

function selectPlatformContent($: cheerio.CheerioAPI, platform: string, url: string): string {
  if (platform === 'chatgpt') {
    const messages: string[] = [];
    $('[data-message-author-role]').each((_, element) => {
      const role = $(element).attr('data-message-author-role') || 'unknown';
      const text = textFor($, element as unknown as HtmlNode, url);
      if (text.length > 10) messages.push('[' + role + ']\n' + text);
    });
    if (messages.length) return messages.join('\n\n');
    const markdown: string[] = [];
    $('.markdown').each((_, element) => {
      const text = textFor($, element as unknown as HtmlNode, url);
      if (text.length > 20) markdown.push(text);
    });
    if (markdown.length) return markdown.join('\n\n---\n\n');
  }

  if (platform === 'claude') {
    const messages: string[] = [];
    $('[role="article"]').each((_, element) => {
      const text = textFor($, element as unknown as HtmlNode, url);
      if (text.length > 20) messages.push(text);
    });
    if (!messages.length) {
      $('[data-is-streaming], [class*="message"], [class*="turn"]').each((_, element) => {
        const text = textFor($, element as unknown as HtmlNode, url);
        if (text.length > 20) messages.push(text);
      });
    }
    if (messages.length) return messages.join('\n\n---\n\n');
  }

  if (platform === 'gemini') {
    const messages: string[] = [];
    $('[class*="conversation-container"] [class*="message"], [class*="model-response"], [class*="user-query"]').each((_, element) => {
      const text = textFor($, element as unknown as HtmlNode, url);
      if (text.length > 20) messages.push(text);
    });
    if (messages.length) return messages.join('\n\n---\n\n');
  }

  if (platform === 'wikipedia') {
    $(WIKI_NOISE).remove();
    const article = $('#mw-content-text .mw-parser-output').first()[0]
      ?? $('#mw-content-text').first()[0]
      ?? $('.mw-parser-output').first()[0];
    const text = textFor($, article as unknown as HtmlNode | undefined, url);
    if (text.length > 50) return text;
  }

  return '';
}

function genericContent($: cheerio.CheerioAPI, url: string): string {
  const selectors = [
    '[role="main"]', 'main', 'article', '[role="article"]',
    '.article-body', '.post-content', '.entry-content', '.content-body', 'body',
  ];
  for (const selector of selectors) {
    const candidates = $(selector).toArray();
    if (!candidates.length) continue;
    const texts = candidates.map(element => textFor($, element as unknown as HtmlNode, url));
    const best = texts.sort((a, b) => b.length - a.length)[0] ?? '';
    if (best.length >= 120) return best;
  }
  return textFor($, $('body').first()[0] as unknown as HtmlNode | undefined, url);
}

/** Parse a user-authorized browser DOM snapshot. No page scripts or remote resources are executed. */
export async function extractReadablePage(html: string, rawUrl: string, hints: ScrapeHints = {}): Promise<ScrapedPage> {
  const url = safeHttpUrl(rawUrl);
  if (!url) throw new Error('A valid HTTP(S) source URL is required');
  if (typeof html !== 'string' || html.length > MAX_HTML_CHARS) {
    throw new Error('HTML snapshot exceeds the 1,050,000 character capture limit');
  }
  const $ = cheerio.load(html);
  let metadata = extractMetadata($, url, hints);
  const detectedPlatform = detectPlatform(url);
  const platform = hints.platform?.trim().slice(0, 40) || detectedPlatform;
  let defuddleContent = '';
  let defuddleTitle = '';
  let defuddleMetadata: ScrapedPageMetadata = {};

  // Run the maintained site-aware extractor against the rendered snapshot only.
  // Disable network fallbacks: the browser extension is the only page fetcher.
  if (!['chatgpt', 'claude', 'gemini', 'wikipedia'].includes(platform)) {
    try {
      const { document } = parseHTML(html);
      const extracted = await Defuddle(document, url, { markdown: true, useAsync: false });
      defuddleContent = typeof extracted.content === 'string' ? extracted.content : '';
      defuddleTitle = typeof extracted.title === 'string' ? extracted.title : '';
      defuddleMetadata = {
        ...(typeof extracted.author === 'string' && extracted.author ? { author: extracted.author } : {}),
        ...(typeof extracted.published === 'string' && extracted.published ? { publishedAt: extracted.published } : {}),
        ...(typeof extracted.site === 'string' && extracted.site ? { siteName: extracted.site } : {}),
        ...(typeof extracted.description === 'string' && extracted.description ? { description: extracted.description } : {}),
        ...(typeof extracted.language === 'string' && extracted.language ? { language: extracted.language } : {}),
      };
    } catch {
      // Fall through to SCIMEM's deterministic Cheerio extraction.
    }
  }
  metadata = { ...defuddleMetadata, ...metadata };
  const jsonLd = readJsonLd($);
  const h1 = $('h1').first().text().trim();
  const title = (hints.title?.trim() || (typeof jsonLd.find(item => typeof item.headline === 'string')?.headline === 'string'
    ? String(jsonLd.find(item => typeof item.headline === 'string')?.headline)
    : undefined) || meta($, ['meta[property="og:title"]']) || h1 || defuddleTitle || $('title').first().text().trim() || url).slice(0, 300);

  $('script,style,noscript,svg,head,iframe,form,button,nav,footer,aside,canvas,video,audio,dialog,input,select,textarea,template,[role="navigation"],[role="banner"],[role="complementary"],.breadcrumb,.sidebar,.cookie-banner,.modal,.popup,.site-header,.site-footer,.advertisement').remove();
  let content = selectPlatformContent($, platform, url);
  if (content.length < 50) {
    const complete=genericContent($,url);
    // Article extractors intentionally prefer one article. A page can contain
    // several articles, documentation sections, or a trailing appendix.
    // Keep the complete readable main region when it is substantially longer.
    content=complete.length>defuddleContent.trim().length*1.2?complete:
      defuddleContent.trim().length>=50?defuddleContent:complete;
  }
  content = compactText(content);
  if(content.length>MAX_TEXT_CHARS)throw new Error('Readable page exceeds 500,000 characters; capture separate sections rather than losing the end.');
  const wordCount = content ? (content.match(/\S+/g) ?? []).length : 0;
  return {
    url,
    title,
    platform,
    content,
    metadata,
    wordCount,
    readingMinutes: wordCount ? Math.max(1, Math.ceil(wordCount / 200)) : 0,
  };
}
