export interface CaptureMetadata {
  canonicalUrl?: string;
  description?: string;
  author?: string;
  publishedAt?: string;
  siteName?: string;
  language?: string;
  keywords?: string[];
}
export interface RawPageCapture {
  url: string;
  title: string;
  html: string;
  content?: string;
  selectedText: string;
  metadata?: CaptureMetadata;
}
const MAX_HTML_CHARS = 650_000;

export interface LocalCapturePayload {
  project:string;title:string;url:string;platform:string;captureMode:'selection'|'page';
  html?:string;content?:string;metadata?:CaptureMetadata;
}
export function buildLocalCapturePayload(data: RawPageCapture, selectedOnly: boolean, project: string):LocalCapturePayload {
  if (!project.trim()) throw new Error('Enter a project name before capturing.');
  let url: string;
  try {
    const parsed = new URL(data.url);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.username || parsed.password) {
      throw new Error();
    }
    url = parsed.href;
  } catch {
    throw new Error('Only normal HTTP(S) websites can be captured. Chrome protects browser-internal pages.');
  }
  if (selectedOnly) {
    const content = data.selectedText.trim().slice(0, 200_000);
    if (!content) throw new Error('Select text on the page first, then press Capture selection.');
    return {
      project: project.trim(),
      title: data.title.trim().slice(0, 300) || 'Selected page text',
      content,
      url,
      platform: 'browser-extension',
      captureMode: 'selection' as const,
    };
  }
  const html = data.html.trim();
  const content=data.content?.trim();
  if (!html && !content) throw new Error('No readable page content was captured. Reload the page and try again.');
  if (html.length > MAX_HTML_CHARS) throw new Error('This page is too large to capture in one pass. Select the relevant section instead.');
  if(content && content.length>500_000)throw new Error('Readable page exceeds 500,000 characters; capture in sections.');
  const metadata = data.metadata ?? {};
  return {
    project: project.trim(),
    title: data.title.trim().slice(0, 300) || 'Captured page',
    ...(content?{content}:{html}),
    url,
    platform: 'browser-extension',
    captureMode: 'page' as const,
    metadata: {
      ...(metadata.canonicalUrl ? { canonicalUrl: metadata.canonicalUrl.slice(0, 2_000) } : {}),
      ...(metadata.description ? { description: metadata.description.slice(0, 2_000) } : {}),
      ...(metadata.author ? { author: metadata.author.slice(0, 300) } : {}),
      ...(metadata.publishedAt ? { publishedAt: metadata.publishedAt.slice(0, 100) } : {}),
      ...(metadata.siteName ? { siteName: metadata.siteName.slice(0, 300) } : {}),
      ...(metadata.language ? { language: metadata.language.slice(0, 40) } : {}),
      ...(metadata.keywords?.length ? { keywords: metadata.keywords.slice(0, 30).map(word => word.slice(0, 100)) } : {}),
    },
  };
}
