/**
 * NVIDIA rerank client — an OPTIONAL quality step with fallback chain.
 *
 * S1.3b verified the endpoint and request shape
 * (`POST https://ai.api.nvidia.com/v1/retrieval/nvidia/reranking`, body
 * `{ model, query: {text}, passages: [{text}] }`) but the account is NOT
 * provisioned for rerank functions yet (404 "Function not found for account").
 * So every failure surfaces as RerankUnavailableError and callers must fall
 * back to the pre-rerank order — never crash the retrieval pipeline.
 */
import { serverEnv } from '@scimem/core';
import type { RerankResult } from './types.js';

export class RerankUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RerankUnavailableError';
  }
}

export interface RerankRequest {
  query: string;
  passages: string[];
  topN?: number;
}

function parseFallbackModels(envValue: string | undefined): string[] {
  if (!envValue) return [];
  return envValue.split(',').map((m) => m.trim()).filter(Boolean);
}

export async function rerank(request: RerankRequest): Promise<RerankResult> {
  const env = serverEnv();
  const primaryModel = env.NVIDIA_RERANK_MODEL;
  const fallbackModels = parseFallbackModels(env.NVIDIA_RERANK_FALLBACK_MODELS);
  
  // If no primary model configured, rerank is not available
  if (!primaryModel) {
    throw new RerankUnavailableError('NVIDIA_RERANK_MODEL not configured');
  }
  
  const allModels = [primaryModel, ...fallbackModels];

  const baseBody = {
    query: { text: request.query },
    passages: request.passages.map((text) => ({ text })),
  };

  for (const model of allModels) {
    const start = Date.now();
    let res: Response;
    try {
      res = await fetch('https://ai.api.nvidia.com/v1/retrieval/nvidia/reranking', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.NVIDIA_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...baseBody, model }),
      });
    } catch (e) {
      // network error = try next fallback
      continue;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      if (/402|404|429/.test(String(res.status))) continue;
      throw new RerankUnavailableError(`rerank ${res.status} (${model}): ${text.slice(0, 200)}`);
    }
    const body = (await res.json()) as { rankings?: { index: number; logit: number }[] };
    if (!body.rankings) {
      throw new RerankUnavailableError('rerank: response missing rankings');
    }
    const subset = request.topN && request.topN > 0 ? body.rankings.slice(0, request.topN) : body.rankings;
    return {
      ranked: subset.map((r) => r.index),
      scores: subset.map((r) => r.logit),
      latencyMs: Date.now() - start,
      model,
    };
  }
  throw new RerankUnavailableError(`All NVIDIA rerank fallback models exhausted (${allModels.join(', ')})`);
}

/**
 * Reorder an array of results best-first using rerank, wrapped so callers can
 * do it in one line: `const ordered = (await safeRerank(try)) ?? original`.
 */
export async function safeRerank<T extends { content: string }>(
  query: string,
  items: T[],
): Promise<T[] | null> {
  try {
    const { ranked } = await rerank({ query, passages: items.map((i) => i.content) });
    return ranked
      .map((idx) => items[idx])
      .filter((x): x is T => x !== undefined);
  } catch (e) {
    if (e instanceof RerankUnavailableError) return null;
    throw e;
  }
}