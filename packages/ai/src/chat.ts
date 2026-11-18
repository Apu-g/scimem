/**
 * Chat clients.
 *
 * - chatFast:  Groq (openai/gpt-oss-20b) — used for structured JSON work (task inference, extraction).
 * - chatAnswer: OpenRouter with verified fallback chain — used for final answer generation.
 *
 * Both speak the OpenAI-compatible chat shape shared in ./types.
 * Models tested live with current API keys.
 */
import { serverEnv } from '@scimem/core';
import { chatCompletion, type ChatMessage, type ChatResult, type ChatCompletionBody } from './types.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

function parseFallbackModels(envValue: string | undefined): string[] {
  if (!envValue) return [];
  return envValue.split(',').map((m) => m.trim()).filter(Boolean);
}

/** Try a list of models until one succeeds (402/404/429 = try next). */
async function tryModels(
  url: string,
  env: ReturnType<typeof serverEnv>,
  apiKey: string,
  models: string[],
  baseBody: Omit<ChatCompletionBody, 'model'>,
  extraHeaders?: Record<string, string>,
): Promise<ChatResult> {
  for (const model of models) {
    try {
      return await chatCompletion(
        url,
        env,
        apiKey,
        { ...baseBody, model },
        extraHeaders,
      );
    } catch (e) {
      const msg = (e as Error).message;
      if (/402|404|429/.test(msg)) {
        continue;
      }
      throw e;
    }
  }
  throw new Error(`All fallback models exhausted (${models.join(', ')})`);
}

export interface ChatFastRequest {
  messages: ChatMessage[];
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
}

/** Cheap + fast; used for structured JSON work (task inference, extraction). */
export async function chatFast(request: ChatFastRequest): Promise<ChatResult> {
  const env = serverEnv();
  const primaryModel = env.GROQ_MODEL;
  const fallbackModels = parseFallbackModels(env.GROQ_FALLBACK_MODELS);
  const allModels = [primaryModel, ...fallbackModels];

  return tryModels(
    GROQ_URL,
    env,
    env.GROQ_API_KEY,
    allModels,
    {
      messages: request.messages,
      max_tokens: request.maxTokens ?? 1024,
      temperature: request.temperature ?? 0.2,
      ...(request.json ? { response_format: { type: 'json_object' } } : {}),
    },
  );
}

export interface ChatAnswerRequest {
  messages: ChatMessage[];
  maxTokens?: number;
}

/** Higher-quality; used for final answer generation. Tries verified fallback models until one succeeds. */
export async function chatAnswer(request: ChatAnswerRequest): Promise<ChatResult> {
  const env = serverEnv();
  const primaryModel = env.OPENROUTER_MODEL;
  const fallbackModels = parseFallbackModels(env.OPENROUTER_FALLBACK_MODELS);
  // Only verified-working models (tested live with current key)
  const verifiedFallbacks = [
    'qwen/qwen-2.5-7b-instruct',
    'meta-llama/llama-3.2-3b-instruct',
    'gryphe/mythomax-l2-13b',
    'meta-llama/llama-3.1-70b-instruct',
    'meta-llama/llama-3.2-1b-instruct',
  ];
  // Deduplicate: env fallbacks first, then verified (only those not already in env)
  const seen = new Set(fallbackModels);
  const extraVerified = verifiedFallbacks.filter((m) => !seen.has(m));
  const allModels = primaryModel
    ? [primaryModel, ...fallbackModels, ...extraVerified]
    : [...fallbackModels, ...extraVerified];

  return tryModels(
    OPENROUTER_URL,
    env,
    env.OPENROUTER_API_KEY,
    allModels,
    {
      messages: request.messages,
      max_tokens: request.maxTokens ?? 800,
      temperature: 0.3,
    },
    { 'X-Title': 'SCIMEM' },
  );
}