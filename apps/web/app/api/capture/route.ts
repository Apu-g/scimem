import { NextRequest, NextResponse, after } from 'next/server';
import { embed, toVectorLiteral } from '@scimem/ai';
import { authedClient } from '@/lib/supabase/auth';
import { resolveProject, estTokens, sha256Hex, splitChunks } from '@/lib/pipeline';
import { persistKnowledgeForEvent } from '@/lib/intelligence';

export const dynamic = 'force-dynamic';
const MAX_CAPTURE_CHARS = 120_000;

export async function POST(req: NextRequest) {
  let body: { content?: string; title?: string; projectName?: string; url?: string; sourceType?: 'note' | 'ai_chat' };
  try { body = await req.json() as typeof body; }
  catch { return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 }); }

  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) return NextResponse.json({ error: 'content required' }, { status: 400 });
  if (content.length > MAX_CAPTURE_CHARS) return NextResponse.json({ error: 'content exceeds 120000 character limit' }, { status: 413 });

  let url: string | null = null;
  if (body.url) {
    try {
      const parsed = new URL(body.url);
      if (!['http:', 'https:'].includes(parsed.protocol)) return NextResponse.json({ error: 'url must use http or https' }, { status: 400 });
      url = parsed.href;
    } catch { return NextResponse.json({ error: 'invalid url' }, { status: 400 }); }
  }

  const { supabase, user } = await authedClient(req);
  if (!supabase || !user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const started = Date.now();
  try {
    const project = await resolveProject(supabase, user.id, body.projectName);
    if (!project) return NextResponse.json({ error: 'failed to resolve project' }, { status: 500 });

    const hash = await sha256Hex(content);
    const { data: existing } = await supabase.from('events').select('id')
      .eq('project_id', project.id).eq('content_hash', hash).maybeSingle();
    if (existing) {
      after(async () => {
        try { await persistKnowledgeForEvent(supabase, { projectId: project.id, eventId: existing.id, content }); }
        catch { /* capture already succeeded; background extraction is best effort */ }
      });
      return NextResponse.json({ ok: true, duplicate: true, event_id: existing.id, latency_ms: Date.now() - started });
    }

    const parts = splitChunks(content);
    const embedded = await embed({ texts: parts, inputType: 'passage' });
    const { data: event, error: eventError } = await supabase.from('events').insert({
      project_id: project.id, user_id: user.id, source_type: body.sourceType ?? 'note',
      platform: 'manual', url, title: (body.title ?? content.slice(0, 60)).slice(0, 180),
      content, content_hash: hash, metadata: { source: 'extension-selection', captured_by: 'scimem-extension' },
    }).select('id').single();
    if (eventError || !event) return NextResponse.json({ error: 'event insert failed: ' + eventError?.message }, { status: 500 });

    const rows = parts.map((part, index) => ({
      event_id: event.id, project_id: project.id, chunk_index: index,
      content: part, token_count: estTokens(part),
      embedding: toVectorLiteral(embedded.vectors[index] as number[]),
    }));
    const { error: chunkError } = await supabase.from('chunks').insert(rows);
    if (chunkError) return NextResponse.json({ error: 'chunk insert failed: ' + chunkError.message }, { status: 500 });

    after(async () => {
      try { await persistKnowledgeForEvent(supabase, { projectId: project.id, eventId: event.id, content }); }
      catch { /* capture already succeeded; background extraction is best effort */ }
    });

    return NextResponse.json({
      ok: true, event_id: event.id, chunks: rows.length, dim: embedded.dim,
      model: embedded.model, project: project.name ?? project.id, latency_ms: Date.now() - started,
    });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
