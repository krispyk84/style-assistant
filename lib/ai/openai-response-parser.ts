// On-device port of backend/src/ai/openai-response-parser.ts, for the BYOK
// direct-device-to-OpenAI path (architecture assessment §6, Option A).
// Logic preserved faithfully, including the non-obvious parts (content-
// policy vs. transient-failure classification, the image_generation_call
// output-array search instead of assuming index 0) -- this is exactly the
// "real defensive logic worth preserving, not discarding" the assessment
// doc calls out. Uses console.warn/error instead of the backend's pino
// logger, and AiRequestError instead of HttpError -- see
// ai-request-error.ts's header comment for why this is a deliberate,
// documented duplication rather than a shared module.

import { z } from 'zod';
import { AiRequestError } from './ai-request-error';

export type RawHttpResponse = {
  ok: boolean;
  status: number;
  payload: unknown;
};

export function extractOutputText(payload: unknown): string | null {
  const content = (payload as any)?.choices?.[0]?.message?.content;
  if (typeof content === 'string' && content.trim()) {
    return content;
  }
  // Responses API shape (/v1/responses, used when the request carries an
  // input_file): output[].message.content[].output_text.text — search
  // rather than assume position, same as parseImageWithRefResponse does
  // for image_generation_call items.
  const output = (payload as any)?.output;
  if (Array.isArray(output)) {
    for (const item of output) {
      if (item?.type !== 'message' || !Array.isArray(item?.content)) continue;
      for (const part of item.content) {
        if (part?.type === 'output_text' && typeof part?.text === 'string' && part.text.trim()) {
          return part.text;
        }
      }
    }
  }
  return null;
}

export function parseStructuredResponse<TSchema extends z.ZodTypeAny>(
  raw: RawHttpResponse,
  schema: TSchema,
): { data: z.infer<TSchema>; inputTokens: number; outputTokens: number } {
  const payload = raw.payload as any;

  if (!raw.ok) {
    const openAiError = payload?.error?.message ?? JSON.stringify(payload?.error) ?? 'Unknown OpenAI error';
    console.error('[openai] Responses API request failed', { statusCode: raw.status, responseId: payload?.id, error: openAiError });
    throw new AiRequestError('OPENAI_REQUEST_FAILED', `The AI provider could not complete the request. (HTTP ${raw.status}: ${openAiError})`);
  }

  const outputText = extractOutputText(raw.payload);
  if (!outputText) {
    console.error('[openai] response did not include structured output text', { responseId: payload?.id });
    throw new AiRequestError('OPENAI_INVALID_RESPONSE', 'The AI provider returned an empty response.');
  }

  const parsed = JSON.parse(outputText);
  const validated = schema.safeParse(parsed);

  if (!validated.success) {
    console.error('[openai] response did not match the expected schema', { responseId: payload?.id, issues: validated.error.flatten() });
    throw new AiRequestError('OPENAI_SCHEMA_MISMATCH', 'The AI provider returned an unexpected response shape.');
  }

  // Usage keys differ by endpoint: Chat Completions reports
  // prompt_tokens/completion_tokens, the Responses API input_tokens/
  // output_tokens. Accept either so usage tracking stays correct on
  // both paths.
  const inputTokens: number = payload?.usage?.input_tokens ?? payload?.usage?.prompt_tokens ?? 0;
  const outputTokens: number = payload?.usage?.output_tokens ?? payload?.usage?.completion_tokens ?? 0;

  return { data: validated.data, inputTokens, outputTokens };
}

const RETRYABLE_IMAGE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const CONTENT_POLICY_ERROR_CODES = new Set(['content_policy_violation', 'moderation_blocked', 'image_generation_user_error']);

/**
 * A retired/invalid model name gets its own error code
 * (OPENAI_IMAGE_MODEL_UNAVAILABLE), distinct from the generic
 * OPENAI_IMAGE_FAILED -- this is what lets generateImage's fallback-chain
 * loop tell "this specific model is gone, try the next one" apart from
 * "this request failed for some other reason, don't retry with a
 * different model." Confirmed shapes: a 404 with error.code
 * "model_not_found", or (observed directly on a real retired model,
 * 'gpt-image-1-mini') a 400 with error.code "invalid_value" and a message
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

    console.error(
      isContentPolicy ? '[openai] image generation rejected by content policy' : '[openai] image generation failed',
      { ...logContext, statusCode: raw.status, errorCode, error: errorMessage, retryable, contentPolicy: isContentPolicy, modelUnavailable },
    );

    // The message includes the raw status/code/text from OpenAI itself
    // (not just a generic string) -- under BYOK there's no server-side log
    // to check afterward, so the on-device error message IS the
    // diagnostic; this is the only way to actually see why a call failed.
    const detail = `(HTTP ${raw.status}${errorCode ? `, ${errorCode}` : ''}: ${typeof errorMessage === 'string' ? errorMessage : JSON.stringify(errorMessage)})`;
    if (isContentPolicy) {
      throw new AiRequestError('OPENAI_IMAGE_CONTENT_POLICY', `The AI provider flagged this request and could not generate a sketch for it. ${detail}`, false);
    }
    if (modelUnavailable) {
      throw new AiRequestError('OPENAI_IMAGE_MODEL_UNAVAILABLE', `The configured image model is unavailable. ${detail}`, false);
    }
    throw new AiRequestError('OPENAI_IMAGE_FAILED', `The AI provider could not generate the sketch. ${detail}`, retryable);
  }

  const imageBase64 = payload?.data?.[0]?.b64_json;
  if (typeof imageBase64 !== 'string' || !imageBase64) {
    console.error('[openai] image generation response did not include image data', { ...logContext, payload });
    throw new AiRequestError('OPENAI_IMAGE_INVALID', 'The AI provider returned an invalid sketch response.', true);
  }

  return { imageBase64 };
}

/**
 * Parses the Responses API format used when 1+ reference images are passed.
 * The generated image comes back as an "image_generation_call" item inside
 * the `output` array -- NOT necessarily at index 0 (the model can emit a
 * preceding reasoning/message item first) -- search rather than assume
 * position.
 */
export function parseImageWithRefResponse(raw: RawHttpResponse): { imageBase64: string; inputTokens: number; outputTokens: number } {
  const payload = raw.payload as any;

  if (!raw.ok) {
    const errorCode = payload?.error?.code as string | undefined;
    const errorMessage = payload?.error?.message ?? payload?.error ?? 'Unknown OpenAI image generation error';
    const modelUnavailable = isModelUnavailable(raw.status, errorCode, errorMessage);
    const detail = `(HTTP ${raw.status}${errorCode ? `, ${errorCode}` : ''}: ${typeof errorMessage === 'string' ? errorMessage : JSON.stringify(errorMessage)})`;
    console.error('[openai] image generation (with style ref) failed', { statusCode: raw.status, errorCode, error: errorMessage, modelUnavailable });
    if (modelUnavailable) {
      throw new AiRequestError('OPENAI_IMAGE_MODEL_UNAVAILABLE', `The configured image model is unavailable. ${detail}`, false);
    }
    throw new AiRequestError('OPENAI_IMAGE_FAILED', `The AI provider could not generate the sketch. ${detail}`);
  }

  const output = Array.isArray(payload?.output) ? payload.output : [];
  const imageItem =
    output.find((item: any) => item?.type === 'image_generation_call' && typeof item?.result === 'string' && item.result) ??
    output.find((item: any) => typeof item?.result === 'string' && item.result);
  const imageBase64 = imageItem?.result;

  if (typeof imageBase64 !== 'string' || !imageBase64) {
    console.error('[openai] Responses API image generation did not include image data', { payload });
    throw new AiRequestError('OPENAI_IMAGE_INVALID', 'The AI provider returned an invalid sketch response.');
  }

  const inputTokens: number = payload?.usage?.input_tokens ?? 0;
  const outputTokens: number = payload?.usage?.output_tokens ?? 0;

  return { imageBase64, inputTokens, outputTokens };
}
