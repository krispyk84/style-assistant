import { z } from 'zod';

import { logger } from '../config/logger.js';
import { HttpError } from '../lib/http-error.js';

// ── Internal transport → parser contract ──────────────────────────────────────
// The transport layer (fetch) produces this shape and hands it to the parser.
// The parser never sees the raw Response object; it never calls .json().

export type RawHttpResponse = {
  ok: boolean;      // response.ok — true iff HTTP 2xx
  status: number;   // HTTP status code
  payload: unknown; // result of response.json() — null if body parsing failed
};

// ── Output text extraction ────────────────────────────────────────────────────
// Reads the Chat Completions response shape: choices[0].message.content

export function extractOutputText(payload: unknown): string | null {
  const content = (payload as any)?.choices?.[0]?.message?.content;
  if (typeof content === 'string' && content.trim()) {
    return content;
  }
  return null;
}

// ── Structured response parser ────────────────────────────────────────────────
// Validates the HTTP status, extracts and JSON-parses the output text, runs Zod
// validation, and extracts token counts for usage tracking.
// Throws HttpError on every failure path — none of these are retryable.

export function parseStructuredResponse<TSchema extends z.ZodTypeAny>(
  raw: RawHttpResponse,
  schema: TSchema,
): { data: z.infer<TSchema>; inputTokens: number; outputTokens: number } {
  const payload = raw.payload as any;

  if (!raw.ok) {
    const openAiError = payload?.error?.message ?? JSON.stringify(payload?.error) ?? 'Unknown OpenAI error';
    logger.error(
      { statusCode: raw.status, responseId: payload?.id, error: openAiError },
      'OpenAI Responses API request failed',
    );
    throw new HttpError(502, 'OPENAI_REQUEST_FAILED', 'The AI provider could not complete the request.');
  }

  const outputText = extractOutputText(raw.payload);
  if (!outputText) {
    logger.error({ responseId: payload?.id }, 'OpenAI response did not include structured output text');
    throw new HttpError(502, 'OPENAI_INVALID_RESPONSE', 'The AI provider returned an empty response.');
  }

  const parsed = JSON.parse(outputText);
  const validated = schema.safeParse(parsed);

  if (!validated.success) {
    logger.error(
      { responseId: payload?.id, issues: validated.error.flatten() },
      'OpenAI response did not match the expected schema',
    );
    throw new HttpError(502, 'OPENAI_SCHEMA_MISMATCH', 'The AI provider returned an unexpected response shape.');
  }

  const inputTokens: number = payload?.usage?.prompt_tokens ?? 0;
  const outputTokens: number = payload?.usage?.completion_tokens ?? 0;

  return { data: validated.data, inputTokens, outputTokens };
}

// ── Image response parser ─────────────────────────────────────────────────────

// Status codes worth retrying — transient upstream/rate-limit failures. Everything else
// (400 content-policy rejection, 401/403 auth, etc.) is a permanent failure for that prompt.
const RETRYABLE_IMAGE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const CONTENT_POLICY_ERROR_CODES = new Set(['content_policy_violation', 'moderation_blocked', 'image_generation_user_error']);

/**
 * A retired/invalid model name gets its own error code
 * (OPENAI_IMAGE_MODEL_UNAVAILABLE), distinct from the generic
 * OPENAI_IMAGE_FAILED -- this is what lets the caller (openai-client.ts's
 * generateImage) tell "this specific model is gone, try the next one in
 * the fallback chain" apart from "this request failed for some other
 * reason, don't retry with a different model." Confirmed shapes: a 404
 * with error.code "model_not_found", or (observed directly against a real
 * retired model) a 400 with error.code "invalid_value" and a message
 * like "The model 'x' does not exist."
 */
function isModelUnavailable(status: number, errorCode: string | undefined, errorMessage: unknown): boolean {
  if (status === 404) return true;
  if (errorCode === 'model_not_found') return true;
  if (status === 400 && errorCode === 'invalid_value' && typeof errorMessage === 'string' && /does not exist/i.test(errorMessage)) return true;
  return false;
}

export function parseImageResponse(raw: RawHttpResponse, logContext?: Record<string, unknown>): { imageBase64: string } {
  const payload = raw.payload as any;

  if (!raw.ok) {
    const errorCode = payload?.error?.code as string | undefined;
    const errorMessage = payload?.error?.message ?? payload?.error ?? 'Unknown OpenAI image generation error';
    const isContentPolicy = errorCode ? CONTENT_POLICY_ERROR_CODES.has(errorCode) : false;
    const modelUnavailable = !isContentPolicy && isModelUnavailable(raw.status, errorCode, errorMessage);
    const retryable = !isContentPolicy && !modelUnavailable && RETRYABLE_IMAGE_STATUS_CODES.has(raw.status);
    const detail = `(HTTP ${raw.status}${errorCode ? `, ${errorCode}` : ''}: ${typeof errorMessage === 'string' ? errorMessage : JSON.stringify(errorMessage)})`;

    logger.error(
      { ...logContext, statusCode: raw.status, errorCode, error: errorMessage, retryable, contentPolicy: isContentPolicy, modelUnavailable },
      isContentPolicy ? 'OpenAI image generation rejected by content policy' : 'OpenAI image generation failed',
    );

    if (isContentPolicy) {
      throw new HttpError(422, 'OPENAI_IMAGE_CONTENT_POLICY', 'The AI provider flagged this request and could not generate a sketch for it.', undefined, false);
    }
    if (modelUnavailable) {
      throw new HttpError(502, 'OPENAI_IMAGE_MODEL_UNAVAILABLE', `The configured image model is unavailable. ${detail}`, undefined, false);
    }
    throw new HttpError(502, 'OPENAI_IMAGE_FAILED', `The AI provider could not generate the sketch. ${detail}`, undefined, retryable);
  }

  const imageBase64 = payload?.data?.[0]?.b64_json;
  if (typeof imageBase64 !== 'string' || !imageBase64) {
    logger.error({ ...logContext, payload }, 'OpenAI image generation response did not include image data');
    throw new HttpError(502, 'OPENAI_IMAGE_INVALID', 'The AI provider returned an invalid sketch response.', undefined, true);
  }

  return { imageBase64 };
}

// ── Image-with-reference response parser ─────────────────────────────────────
// Parses the Responses API format used when 1+ reference images are passed.
// The generated image comes back as an "image_generation_call" item inside
// the `output` array — NOT necessarily at index 0: the model can (and with
// multiple input images, often does) emit a preceding reasoning/message item
// first. Search the array for the actual image-bearing item rather than
// assuming position.

export function parseImageWithRefResponse(raw: RawHttpResponse): { imageBase64: string; inputTokens: number; outputTokens: number } {
  const payload = raw.payload as any;

  if (!raw.ok) {
    const errorCode = payload?.error?.code as string | undefined;
    const errorMessage = payload?.error?.message ?? payload?.error ?? 'Unknown OpenAI image generation error';
    const modelUnavailable = isModelUnavailable(raw.status, errorCode, errorMessage);
    const detail = `(HTTP ${raw.status}${errorCode ? `, ${errorCode}` : ''}: ${typeof errorMessage === 'string' ? errorMessage : JSON.stringify(errorMessage)})`;
    logger.error(
      { statusCode: raw.status, errorCode, error: errorMessage, modelUnavailable },
      'OpenAI image generation (with style ref) failed',
    );
    if (modelUnavailable) {
      throw new HttpError(502, 'OPENAI_IMAGE_MODEL_UNAVAILABLE', `The configured image model is unavailable. ${detail}`, undefined, false);
    }
    throw new HttpError(502, 'OPENAI_IMAGE_FAILED', `The AI provider could not generate the sketch. ${detail}`);
  }

  const output = Array.isArray(payload?.output) ? payload.output : [];
  const imageItem = output.find(
    (item: any) => item?.type === 'image_generation_call' && typeof item?.result === 'string' && item.result,
  ) ?? output.find((item: any) => typeof item?.result === 'string' && item.result);
  const imageBase64 = imageItem?.result;

  if (typeof imageBase64 !== 'string' || !imageBase64) {
    logger.error({ payload }, 'OpenAI Responses API image generation did not include image data');
    throw new HttpError(502, 'OPENAI_IMAGE_INVALID', 'The AI provider returned an invalid sketch response.');
  }

  // The Responses API's usage object uses input_tokens/output_tokens (not
  // Chat Completions' prompt_tokens/completion_tokens) — this covers the
  // gpt-4o-mini conversation (including the reference image(s) as input
  // tokens), NOT the image_generation tool's own image-output cost, which
  // OpenAI bills separately at the underlying image model's rates and isn't
  // itemized in this usage object. See generateImage's cost calculation for
  // how the two are combined into one approximate total.
  const inputTokens: number = payload?.usage?.input_tokens ?? 0;
  const outputTokens: number = payload?.usage?.output_tokens ?? 0;

  return { imageBase64, inputTokens, outputTokens };
}
