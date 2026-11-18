/**
 * NVIDIA embedding client (OpenAI-compatible endpoint) with fallback chain.
 *
 * Verified in S1.3b: `nvidia/nemotron-3-embed-1b`, dimension 2048, on
 * `POST https://integrate.api.nvidia.com/v1/embeddings`. The `input_type`
 * field is REQUIRED by the model: `query` for user questions, `passage` for
 * stored content. Using the wrong label measurably hurts retrieval.
 */
import { serverEnv } from '@scimem/core';
import type { EmbedResult } from './types.js';

export type EmbedInputType = 'query' | 'passage';

export interface EmbedRequest {
  texts: string[];
  inputType: EmbedInputType;
}

function parseFallbackModels(envValue: string | undefined): string[] {
  if (!envValue) return [];
  return envValue.split(',').map((m) => m.trim()).filter(Boolean);
}

export async function embed(request: EmbedRequest): Promise<EmbedResult> {
  const env = serverEnv();
  if (request.texts.length === 0) throw new Error('embed: no texts given');

  const primaryModel = env.NVIDIA_EMBED_MODEL;
  const fallbackModels = parseFallbackModels(env.NVIDIA_EMBED_FALLBACK_MODELS);
  const allModels = [primaryModel, ...fallbackModels];

  const baseBody = {
    input: request.texts,
    input_type: request.inputType,
    modality: 'text',
    encoding_format: 'float',
  };

  for (const model of allModels) {
    const start = Date.now();
    try {
      const res = await fetch('https://integrate.api.nvidia.com/v1/embeddings', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.NVIDIA_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...baseBody, model }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        // 402/404/429 = try next fallback
        if (/402|404|429/.test(String(res.status))) continue;
        throw new Error(`embed ${res.status} (${model}): ${text.slice(0, 300)}`);
      }
      const body = (await res.json()) as {
        data: { embedding: number[] }[];
        usage?: { total_tokens?: number };
      };
      const vectors = body.data.map((d) => d.embedding);
      for (const [i, v] of vectors.entries()) {
        if (v.length !== env.NVIDIA_EMBED_DIM) {
          throw new Error(
            `embed dim mismatch on text #${i}: expected ${env.NVIDIA_EMBED_DIM}, got ${v.length}`,
          );
        }
      }
      return {
        vectors,
        dim: env.NVIDIA_EMBED_DIM,
        tokensUsed: body.usage?.total_tokens ?? 0,
        latencyMs: Date.now() - start,
        model,
      };
    } catch (e) {
      const msg = (e as Error).message;
      if (/402|404|429/.test(msg)) continue;
      throw e;
    }
  }
  throw new Error(`All NVIDIA embedding fallback models exhausted (${allModels.join(', ')})`);
}

/** Render a 2048-dim float array as the pgvector text literal PostgREST casts cleanly. */
export function toVectorLiteral(values: number[]): string {
  return `[${values.join(',')}]`;
}