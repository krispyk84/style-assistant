// On-device OpenAI client for the BYOK path (architecture assessment §6,
// Option A) -- the direct replacement for routing through
// backend/src/ai/openai-client.ts. Reuses domain/ai-prompts/openai-request-builder.ts's
// pure body builders (the actual shared module, not a duplicate -- those
// have zero backend-specific dependency and were already moved to
// domain/ in Phase 1) and lib/ai/openai-response-parser.ts +
// openai-retry-handler.ts (ported, not shared -- see those files' header
// comments for why).
//
// The API key is read fresh on every call rather than cached in memory,
// so a key change in Settings takes effect on the very next request
// without needing the app to be restarted.

import { z } from 'zod';
import {
  buildStructuredRequestBody,
  buildImageRequestBody,
  buildImageWithRefRequestBody,
  type InputContent,
  type JsonSchemaConfig,
} from '@/domain/ai-prompts/openai-request-builder';
import { parseStructuredResponse, parseImageResponse, parseImageWithRefResponse, type RawHttpResponse } from './openai-response-parser';
import { withRetry, MAX_RETRIES } from './openai-retry-handler';
import { AiRequestError } from './ai-request-error';
import { getOpenAiApiKey } from './api-key-store';

const OPENAI_BASE_URL = 'https://api.openai.com';
const OPENAI_TIMEOUT_MS = 60_000;
const OPENAI_IMAGE_TIMEOUT_MS = 120_000;
const OPENAI_IMAGE_REF_TIMEOUT_MS = 180_000;

export const DEFAULT_RESPONSES_MODEL = 'gpt-4o-mini';
export const DEFAULT_IMAGE_MODEL = 'gpt-image-1';
export const DEFAULT_OUTFIT_SKETCH_MODEL = 'gpt-image-1-mini';
export const DEFAULT_IMAGE_REF_MODEL = 'gpt-4o-mini';

export type UsageReport = { feature: string; model: string; inputTokens?: number; outputTokens?: number };
export type OnUsage = (usage: UsageReport) => void;

async function requireApiKey(): Promise<string> {
  const key = await getOpenAiApiKey();
  if (!key) {
    throw new AiRequestError(
      'OPENAI_API_KEY_MISSING',
      'Add your OpenAI API key in Settings to use AI features.',
      false,
    );
  }
  return key;
}

async function dispatch(url: string, body: object, signal: AbortSignal, apiKey: string): Promise<RawHttpResponse> {
  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, payload };
}

type CreateStructuredResponseInput<TSchema extends z.ZodTypeAny> = {
  schema: TSchema;
  jsonSchema: JsonSchemaConfig;
  instructions: string;
  userContent: InputContent[];
  feature?: string;
  model?: string;
  onUsage?: OnUsage;
};

type GenerateImageInput = {
  prompt: string;
  size?: '1024x1024' | '768x1024' | '1024x1536' | '1536x1024' | 'auto';
  quality?: 'low' | 'medium' | 'high' | 'auto';
  outputFormat?: 'png' | 'jpeg' | 'webp';
  feature?: string;
  model?: string;
  styleRefImageUrls?: string[];
  logContext?: Record<string, unknown>;
  onUsage?: OnUsage;
};

export const openAiClient = {
  async createStructuredResponse<TSchema extends z.ZodTypeAny>(
    input: CreateStructuredResponseInput<TSchema>,
  ): Promise<z.infer<TSchema>> {
    const apiKey = await requireApiKey();
    const model = input.model ?? DEFAULT_RESPONSES_MODEL;

    const result = await withRetry(
      {
        maxRetries: MAX_RETRIES,
        timeoutMs: OPENAI_TIMEOUT_MS,
        feature: input.feature,
        timeoutCode: 'OPENAI_TIMEOUT',
        timeoutMessage: 'The AI provider timed out.',
        unavailableCode: 'OPENAI_UNAVAILABLE',
        unavailableMessage: 'The AI provider is currently unavailable.',
      },
      (signal) =>
        dispatch(
          `${OPENAI_BASE_URL}/v1/chat/completions`,
          buildStructuredRequestBody({ model, instructions: input.instructions, userContent: input.userContent, jsonSchema: input.jsonSchema }),
          signal,
          apiKey,
        ).then((raw) => parseStructuredResponse(raw, input.schema)),
    );

    if (input.feature) {
      input.onUsage?.({ feature: input.feature, model, inputTokens: result.inputTokens, outputTokens: result.outputTokens });
    }

    return result.data;
  },

  async generateImage(input: GenerateImageInput): Promise<{ mimeType: string; base64: string }> {
    const apiKey = await requireApiKey();
    const model = input.model ?? DEFAULT_IMAGE_MODEL;
    const size = input.size ?? '1024x1536';
    const quality = input.quality ?? 'medium';
    const outputFormat = input.outputFormat ?? 'jpeg';
    const useStyleRef = Array.isArray(input.styleRefImageUrls) && input.styleRefImageUrls.length > 0 && input.styleRefImageUrls.every((url) => url.startsWith('https://'));

    const result = await withRetry(
      {
        maxRetries: MAX_RETRIES,
        timeoutMs: useStyleRef ? OPENAI_IMAGE_REF_TIMEOUT_MS : OPENAI_IMAGE_TIMEOUT_MS,
        feature: input.feature,
        timeoutCode: 'OPENAI_IMAGE_TIMEOUT',
        timeoutMessage: 'The AI provider timed out while generating the sketch.',
        unavailableCode: 'OPENAI_IMAGE_UNAVAILABLE',
        unavailableMessage: 'The AI provider is currently unavailable for sketches.',
      },
      (signal) =>
        useStyleRef
          ? dispatch(
              `${OPENAI_BASE_URL}/v1/responses`,
              buildImageWithRefRequestBody({ model: DEFAULT_IMAGE_REF_MODEL, prompt: input.prompt, styleRefImageUrls: input.styleRefImageUrls!, size, quality, outputFormat }),
              signal,
              apiKey,
            ).then((raw) => parseImageWithRefResponse(raw))
          : dispatch(
              `${OPENAI_BASE_URL}/v1/images/generations`,
              buildImageRequestBody({ model, prompt: input.prompt, size, quality, outputFormat }),
              signal,
              apiKey,
            ).then((raw) => parseImageResponse(raw, input.logContext)),
    );

    if (input.feature) {
      const usedModel = useStyleRef ? DEFAULT_IMAGE_REF_MODEL : model;
      const tokenUsage = 'inputTokens' in result ? result : {};
      input.onUsage?.({ feature: input.feature, model: usedModel, ...tokenUsage });
    }

    return {
      mimeType: `image/${outputFormat}`,
      // Returned as base64, not decoded to bytes: expo-file-system's
      // File.write() accepts a base64 string directly via
      // { encoding: 'base64' } (local-image-store.ts's saveImageBase64),
      // so there's no need to depend on a global atob/Buffer polyfill
      // whose availability under Hermes shouldn't be assumed.
      base64: result.imageBase64,
    };
  },
};
