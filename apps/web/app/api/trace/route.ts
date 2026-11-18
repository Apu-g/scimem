import { NextRequest, NextResponse } from 'next/server';
import { authedClient } from '@/lib/supabase/auth';
import { defaultProject, findProjectByName } from '@/lib/pipeline';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { supabase, user } = await authedClient(req);
  if (!supabase || !user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const name = req.nextUrl.searchParams.get('projectName')?.trim();
  const project = name
    ? await findProjectByName(supabase, user.id, name)
    : await defaultProject(supabase, user.id);
  if (!project) {
    return NextResponse.json({ error: name ? 'project not found: "' + name + '"' : 'no project yet' }, { status: 404 });
  }

  const [eventsRes, chunksRes, asksRes, knowledgeRes, provenanceRes, researchRes] = await Promise.all([
    supabase.from('events')
      .select('id, url, title, source_type, platform, metadata, captured_at')
      .eq('project_id', project.id).order('captured_at', { ascending: false }).limit(100),
    supabase.from('chunks').select('id, event_id').eq('project_id', project.id),
    supabase.from('queries')
      .select('id, question, answer, client, latency_ms, tokens_raw, tokens_compiled, plan, pack, created_at')
      .eq('project_id', project.id).order('created_at', { ascending: false }).limit(30),
    supabase.from('knowledge_items')
      .select('id, kind, subject_key, statement, status, confidence, valid_from, superseded_at, superseded_by')
      .eq('project_id', project.id).order('valid_from', { ascending: false }).limit(100),
    supabase.from('provenance_links')
      .select('id, from_type, from_id, to_type, to_id, relation, created_at')
      .eq('project_id', project.id).order('created_at', { ascending: false }).limit(250),
    supabase.from('research_pages')
      .select('id, url, domain, title, snippet, status, visit_count, first_seen, last_seen, last_checked_at, snapshot_path')
      .eq('project_id', project.id).order('last_seen', { ascending: false }).limit(100),
  ]);

  const results = [
    ['events', eventsRes], ['chunks', chunksRes], ['queries', asksRes],
    ['knowledge', knowledgeRes], ['provenance', provenanceRes], ['research', researchRes],
  ] as const;
  for (const [label, result] of results) {
    if (result.error) return NextResponse.json({ error: label + ' load failed: ' + result.error.message }, { status: 500 });
  }

  const chunks = (chunksRes.data ?? []) as Array<{ id: string; event_id: string }>;
  const chunksByEvent = new Map<string, number>();
  for (const chunk of chunks) chunksByEvent.set(chunk.event_id, (chunksByEvent.get(chunk.event_id) ?? 0) + 1);

  const sources = (eventsRes.data ?? []).map((event: {
    id: string; url: string | null; title: string | null; source_type: string;
    platform: string | null; metadata?: Record<string, unknown> | null; captured_at: string;
  }) => {
    const metadata = event.metadata ?? {};
    return {
      id: event.id, title: event.title || event.url || 'Untitled source', url: event.url,
      platform: String(metadata.platform ?? event.platform ?? event.source_type),
      source_type: event.source_type, captured_at: event.captured_at,
      chunks: chunksByEvent.get(event.id) ?? 0,
      visits: typeof metadata.visit_count === 'number' ? metadata.visit_count : null,
      has_snapshot: Boolean(metadata.snapshot_path), has_screenshot: Boolean(metadata.screenshot_path),
    };
  });

  const asks = (asksRes.data ?? []).map((ask: {
    id: string; question: string; answer: string | null; client: string;
    latency_ms: number | null; tokens_raw: number | null; tokens_compiled: number | null;
    plan: Record<string, unknown> | null; pack: Record<string, unknown> | null; created_at: string;
  }) => ({
    id: ask.id, question: ask.question, answer: ask.answer?.slice(0, 600) ?? null,
    client: ask.client, latency_ms: ask.latency_ms,
    tokens_in: ask.tokens_raw, tokens_out: ask.tokens_compiled,
    plan: ask.plan, pack: ask.pack, created_at: ask.created_at,
  }));

  const knowledge = knowledgeRes.data ?? [];
  const provenance = provenanceRes.data ?? [];
  const research = researchRes.data ?? [];
  return NextResponse.json({
    project: { id: project.id, name: project.name ?? project.id },
    totals: {
      sources: sources.length, chunks: chunks.length, asks: asks.length,
      knowledge: knowledge.length,
      conflicts: knowledge.filter((item: { status: string }) => item.status === 'CONFLICTING').length,
      superseded: knowledge.filter((item: { status: string }) => item.status === 'SUPERSEDED').length,
      research: research.length,
      first_captured_at: sources[sources.length - 1]?.captured_at ?? null,
      last_captured_at: sources[0]?.captured_at ?? null,
    },
    sources, asks, knowledge, provenance, research,
  });
}
