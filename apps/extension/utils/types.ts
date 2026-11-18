export interface StoredSession {
  access_token: string;
  refresh_token?: string;
  email?: string;
}

export interface ProjectRow {
  id: string;
  name: string;
}

export interface CapturePageData {
  url: string;
  title: string;
  html: string;
  screenshot?: string | null;
  selectedText?: string;
}

export interface CapturePageResult {
  ok: boolean;
  event_id?: string;
  page_id?: string;
  chunks?: number;
  url?: string;
  title?: string;
  text_chars?: number;
  snapshot_path?: string | null;
  screenshot_path?: string | null;
  duplicate?: boolean;
  note?: string;
  error?: string;
  latency_ms?: number;
  project?: string;
  platform?: string;
}

export interface AskSource {
  ref: string;
  id: string;
  kind?: string;
  source_type?: string;
  title?: string;
  url?: string | null;
  status?: string;
  subject_key?: string | null;
  similarity: number | null;
  snippet: string;
}

export interface AskResult {
  ok: boolean;
  query_id?: string | null;
  answer: string | null;
  note?: string;
  sources?: AskSource[];
  conflicts?: Array<{ id: string; subjectKey?: string | null; title: string; text: string; status: string }>;
  budget?: {
    limit: number;
    raw_tokens: number;
    compiled_tokens: number;
    saved_tokens: number;
    compression_ratio?: number;
    dropped?: number;
  };
  task?: { summary: string; intent: string };
  model?: string;
  reranked?: boolean;
  latency_ms?: number;
  error?: string;
}

export interface TraceKnowledgeItem {
  id: string;
  kind: string;
  subject_key: string | null;
  statement: string;
  status: string;
  confidence: number;
  valid_from: string;
  superseded_at: string | null;
  superseded_by: string | null;
}

export interface TraceSource {
  id: string;
  title: string;
  url: string | null;
  platform: string;
  source_type: string;
  captured_at: string;
  chunks: number;
  visits: number | null;
  has_snapshot: boolean;
  has_screenshot: boolean;
}

export interface TraceResult {
  project: { id: string; name: string };
  totals: {
    sources: number; chunks: number; asks: number; knowledge: number;
    conflicts: number; superseded: number; research: number;
    first_captured_at: string | null; last_captured_at: string | null;
  };
  sources: TraceSource[];
  asks: Array<{
    id: string; question: string; answer: string | null; client: string;
    latency_ms: number | null; tokens_in: number | null; tokens_out: number | null;
    plan: Record<string, unknown> | null; pack: Record<string, unknown> | null; created_at: string;
  }>;
  knowledge: TraceKnowledgeItem[];
  provenance: Array<{
    id: string; from_type: string; from_id: string; to_type: string; to_id: string;
    relation: string; created_at: string;
  }>;
  research: Array<{
    id: string; url: string; domain: string | null; title: string | null;
    snippet: string | null; status: string; visit_count: number; first_seen: string;
    last_seen: string; last_checked_at: string | null; snapshot_path: string | null;
  }>;
}
