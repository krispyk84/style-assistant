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
  buildStructuredResponsesRequestBody,
  contentRequiresResponsesApi,
  buildImageRequestBody,
  buildImageWithRefRequestBody,
  type InputContent,
  type JsonSchemaConfig,
} from '@/domain/ai-prompts/openai-request-builder';
import { parseStructuredResponse, parseImageResponse, parseImageWithRefResponse, type RawHttpResponse } from './openai-response-parser';
import { withRetry, MAX_RETRIES } from './openai-retry-handler';
import { AiRequestError } from './ai-request-error';
import { getOpenAiApiKey } from './api-key-store';
import { resolveModelConfig } from './model-config';

const OPENAI_BASE_URL = 'https://api.openai.com';
const OPENAI_TIMEOUT_MS = 60_000;
const OPENAI_IMAGE_TIMEOUT_MS = 120_000;
const OPENAI_IMAGE_REF_TIMEOUT_MS = 180_000;

// DEFAULT_IMAGE_MODEL / DEFAULT_OUTFIT_SKETCH_MODEL were removed -- model
// selection is centralized in lib/ai/model-config.ts now, overridable from
// Settings without a code change (see that file's header comment for why).
// DEFAULT_IMAGE_REF_MODEL stays here: it's the Responses API's top-level
// chat orchestrator for reference-conditioned generation (a text-capable
// model, not an image model), so it isn't subject to the same
// retirement risk and isn't part of the image-model configuration surface.
export const DEFAULT_IMAGE_REF_MODEL = 'gpt-4o-mini';

// Same reasoning: transcription is a single, narrow feature (the "Ask a
// Stylist" voice-brief input) with no Settings-configurable override
// anywhere in this app's design, backend included (the backend reads this
// off a plain env var, not a per-request override) -- not added to the
// Settings model-config surface for that reason.
const DEFAULT_TRANSCRIPTION_MODEL = 'gpt-4o-mini-transcribe';
const OPENAI_TRANSCRIPTION_TIMEOUT_MS = 30_000;

export type UsageReport = {
  feature: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  /** Set only by generateImage/editImage -- needed to look up the per-image price (domain/usage/costs.ts's calcImageCost keys on size+quality, not tokens). */
  size?: string;
  quality?: string;
};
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

// /v1/images/edits is multipart/form-data, not JSON -- confirmed against
// OpenAI's current API reference; a developer-reported attempt at a JSON
// body was rejected by the endpoint. No explicit Content-Type header: fetch
// sets the multipart boundary itself from the FormData body. The image part
// uses React Native's {uri, name, type} object form (not a Blob) -- the
// same shape services/uploads/api-uploads-service.ts already uses for file
// uploads, which the RN fetch polyfill reads directly off disk.
async function dispatchMultipart(url: string, formData: FormData, signal: AbortSignal, apiKey: string): Promise<RawHttpResponse> {
  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: { Authorization: `Bearer ${apiKey}` },
    body: formData as unknown as BodyInit,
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
  quality?: 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'auto';
  outputFormat?: 'png' | 'jpeg' | 'webp';
  feature?: string;
  model?: string;
  /** Tried in order after `model` fails with OPENAI_IMAGE_MODEL_UNAVAILABLE (a retired/invalid model id). Defaults to model-config.ts's resolved fallback list. */
  fallbackModels?: string[];
  styleRefImageUrls?: string[];
  logContext?: Record<string, unknown>;
  onUsage?: OnUsage;
};

type EditImageInput = {
  prompt: string;
  /** A local file:// URI or absolute path to the real photo to edit — never base64; the multipart file part reads it directly off disk. */
  imageUri: string;
  imageMimeType?: string;
  size?: '1024x1024' | '768x1024' | '1024x1536' | '1536x1024' | 'auto';
  quality?: 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'auto';
  outputFormat?: 'png' | 'jpeg' | 'webp';
  /** OpenAI's edits-only parameter built specifically to preserve fine details (faces, logos) across an edit -- 'high' for anything involving a real person's face. */
  inputFidelity?: 'high' | 'low';
  feature?: string;
  model?: string;
  fallbackModels?: string[];
  logContext?: Record<string, unknown>;
  onUsage?: OnUsage;
};

export const openAiClient = {
  async createStructuredResponse<TSchema extends z.ZodTypeAny>(
    input: CreateStructuredResponseInput<TSchema>,
  ): Promise<z.infer<TSchema>> {
    const apiKey = await requireApiKey();
    const model = input.model ?? (await resolveModelConfig()).textModel;
    // File content (input_file) has no Chat Completions equivalent — the
    // Responses API is the only structured-output path that accepts it
    // (used by itinerary PDF extraction, which sends the PDF itself).
    // Text/image-only calls keep the existing Chat Completions path.
    const useResponsesApi = contentRequiresResponsesApi(input.userContent);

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
        useResponsesApi
          ? dispatch(
              `${OPENAI_BASE_URL}/v1/responses`,
              buildStructuredResponsesRequestBody({ model, instructions: input.instructions, userContent: input.userContent, jsonSchema: input.jsonSchema }),
              signal,
              apiKey,
            ).then((raw) => parseStructuredResponse(raw, input.schema))
          : dispatch(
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
    const resolvedConfig = await resolveModelConfig();
    const model = input.model ?? resolvedConfig.garmentSketchModel;
    const fallbackModels = (input.fallbackModels ?? resolvedConfig.imageModelFallbacks).filter((m) => m !== model);
    const candidateModels = [model, ...fallbackModels];
    const size = input.size ?? '1024x1536';
    const quality = input.quality ?? 'medium';
    const outputFormat = input.outputFormat ?? 'jpeg';
    // Accepts https:// (web-hosted) or data: (base64, e.g. a local closet
    // item image encoded via localImageToDataUrl) -- on-device reference
    // images are local files, never https, so an https-only check here
    // would make style-ref-conditioned generation impossible to ever use
    // from this client. The Responses API's input_image.image_url field
    // itself documents both as valid (OpenAI API reference, image
    // generation guide) -- this was a self-imposed restriction, not an
    // OpenAI limitation.
    const useStyleRef = Array.isArray(input.styleRefImageUrls) && input.styleRefImageUrls.length > 0 && input.styleRefImageUrls.every((url) => url.startsWith('https://') || url.startsWith('data:'));

    // D11: a failed URL check silently drops EVERY reference image and the
    // call falls back to plain text-to-image — while the prompt still
    // claims a photo is attached. On-device references are always data:
    // URIs, so this only fires on a real wiring bug; log it instead of
    // failing silently.
    if (Array.isArray(input.styleRefImageUrls) && input.styleRefImageUrls.length > 0 && !useStyleRef) {
      console.warn('[openai] style reference images dropped — every URL must start with https:// or data:', { feature: input.feature });
    }

    let result: Awaited<ReturnType<typeof parseImageResponse>> | Awaited<ReturnType<typeof parseImageWithRefResponse>> | undefined;
    let resolvedModel = model;

    // Tries each candidate model in order, moving to the next only when the
    // failure is specifically "this model id doesn't exist/was retired"
    // (OPENAI_IMAGE_MODEL_UNAVAILABLE) -- any other failure (content
    // policy, timeout, transient unavailability already exhausted by
    // withRetry's own retries) propagates immediately without trying a
    // different model.
    for (let i = 0; i < candidateModels.length; i++) {
      const candidateModel = candidateModels[i];
      try {
        result = await withRetry(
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
                  buildImageWithRefRequestBody({
                    orchestratorModel: DEFAULT_IMAGE_REF_MODEL,
                    imageModel: candidateModel,
                    prompt: input.prompt,
                    styleRefImageUrls: input.styleRefImageUrls!,
                    size,
                    quality,
                    outputFormat,
                  }),
                  signal,
                  apiKey,
                ).then((raw) => parseImageWithRefResponse(raw))
              : dispatch(
                  `${OPENAI_BASE_URL}/v1/images/generations`,
                  buildImageRequestBody({ model: candidateModel, prompt: input.prompt, size, quality, outputFormat }),
                  signal,
                  apiKey,
                ).then((raw) => parseImageResponse(raw, input.logContext)),
        );
        resolvedModel = candidateModel;
        if (i > 0) {
          console.warn('[openai] image generation fell back to a different model', { feature: input.feature, unavailableModel: model, fallbackModel: candidateModel });
        }
        break;
      } catch (error) {
        const isModelUnavailable = error instanceof AiRequestError && error.code === 'OPENAI_IMAGE_MODEL_UNAVAILABLE';
        if (isModelUnavailable && i < candidateModels.length - 1) {
          continue;
        }
        throw error;
      }
    }
    if (!result) {
      // Unreachable in practice (the loop above always either returns via
      // `result` or throws), but keeps TypeScript's control-flow analysis
      // honest without a non-null assertion below.
      throw new AiRequestError('OPENAI_IMAGE_FAILED', 'The AI provider could not generate the sketch.');
    }

    if (input.feature) {
      const tokenUsage = 'inputTokens' in result ? result : {};
      input.onUsage?.({ feature: input.feature, model: resolvedModel, size, quality, ...tokenUsage });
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

  /**
   * Edits a real existing photo in place via /v1/images/edits -- a
   * genuinely different operation from generateImage's text-to-image
   * (which always produces a brand-new illustration from a prompt alone).
   * Used only by the Haircut try-on feature: taking a real uploaded
   * headshot and changing the hairstyle (or re-rendering it from a
   * different angle) while preserving the person's actual identity.
   * `inputFidelity: 'high'` is OpenAI's purpose-built mechanism for this —
   * confirmed current via their own "face preservation" cookbook example —
   * not a workaround, BUT it's only a valid parameter for the gpt-image-1
   * family; gpt-image-2.x (this app's default outfitSketchModel) doesn't
   * support it at all and the endpoint hard-rejects an unsupported
   * model/parameter combination (400) rather than silently ignoring it --
   * confirmed as the live cause of a 100% failure rate on real-device
   * testing. Only sent when the resolved candidate model is actually a
   * gpt-image-1-family model; gpt-image-2.x already processes every edit
   * at high fidelity by default per OpenAI's own 2.6 prompting guide, so
   * omitting it there isn't a quality tradeoff, just correctness. Model-
   * unavailable fallback mirrors generateImage's own loop exactly.
   */
  async editImage(input: EditImageInput): Promise<{ mimeType: string; base64: string }> {
    const apiKey = await requireApiKey();
    const resolvedConfig = await resolveModelConfig();
    const model = input.model ?? resolvedConfig.outfitSketchModel;
    const fallbackModels = (input.fallbackModels ?? resolvedConfig.imageModelFallbacks).filter((m) => m !== model);
    const candidateModels = [model, ...fallbackModels];
    const size = input.size ?? '1024x1536';
    const quality = input.quality ?? 'high';
    const outputFormat = input.outputFormat ?? 'jpeg';
    const inputFidelity = input.inputFidelity ?? 'high';

    let result: Awaited<ReturnType<typeof parseImageResponse>> | undefined;
    let resolvedModel = model;

    for (let i = 0; i < candidateModels.length; i++) {
      const candidateModel = candidateModels[i];
      try {
        result = await withRetry(
          {
            maxRetries: MAX_RETRIES,
            timeoutMs: OPENAI_IMAGE_REF_TIMEOUT_MS,
            feature: input.feature,
            timeoutCode: 'OPENAI_IMAGE_TIMEOUT',
            timeoutMessage: 'The AI provider timed out while editing the photo.',
            unavailableCode: 'OPENAI_IMAGE_UNAVAILABLE',
            unavailableMessage: 'The AI provider is currently unavailable for photo edits.',
          },
          (signal) => {
            const formData = new FormData();
            formData.append('model', candidateModel);
            formData.append('prompt', input.prompt);
            formData.append('size', size);
            formData.append('quality', quality);
            // gpt-image-1-family only -- see this method's own doc comment.
            if (candidateModel.startsWith('gpt-image-1')) {
              formData.append('input_fidelity', inputFidelity);
            }
            formData.append('image', {
              uri: input.imageUri,
              name: `photo.${outputFormat === 'jpeg' ? 'jpg' : outputFormat}`,
              type: input.imageMimeType ?? 'image/jpeg',
            } as unknown as Blob);
            return dispatchMultipart(`${OPENAI_BASE_URL}/v1/images/edits`, formData, signal, apiKey).then((raw) => parseImageResponse(raw, input.logContext));
          },
        );
        resolvedModel = candidateModel;
        if (i > 0) {
          console.warn('[openai] image edit fell back to a different model', { feature: input.feature, unavailableModel: model, fallbackModel: candidateModel });
        }
        break;
      } catch (error) {
        const isModelUnavailable = error instanceof AiRequestError && error.code === 'OPENAI_IMAGE_MODEL_UNAVAILABLE';
        if (isModelUnavailable && i < candidateModels.length - 1) {
          continue;
        }
        throw error;
      }
    }
    if (!result) {
      throw new AiRequestError('OPENAI_IMAGE_FAILED', 'The AI provider could not edit the photo.');
    }

    if (input.feature) {
      const tokenUsage = 'inputTokens' in result ? result : {};
      input.onUsage?.({ feature: input.feature, model: resolvedModel, size, quality, ...tokenUsage });
    }

    return { mimeType: `image/${outputFormat}`, base64: result.imageBase64 };
  },

  /**
   * Transcribes a short voice recording via /v1/audio/transcriptions -- a
   * 4th distinct OpenAI capability alongside structured-response/generate-
   * image/edit-image, used only by the "Ask a Stylist" voice-brief input.
   * Multipart/form-data like editImage, but otherwise deliberately simple
   * (no withRetry/model-fallback machinery): mirrors
   * backend/src/modules/stylist-brief/stylist-brief.service.ts's own
   * directness exactly -- a single fetch with its own timeout/abort, no
   * configurable model override anywhere in this app's design.
   */
  async transcribeAudio(input: {
    audioUri: string;
    fileName: string;
    mimeType: string;
    feature?: string;
    onUsage?: OnUsage;
  }): Promise<{ text: string }> {
    const apiKey = await requireApiKey();
    const model = DEFAULT_TRANSCRIPTION_MODEL;

    const formData = new FormData();
    formData.append('model', model);
    formData.append('file', { uri: input.audioUri, name: input.fileName, type: input.mimeType } as unknown as Blob);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), OPENAI_TRANSCRIPTION_TIMEOUT_MS);

    let raw: RawHttpResponse;
    try {
      raw = await dispatchMultipart(`${OPENAI_BASE_URL}/v1/audio/transcriptions`, formData, controller.signal, apiKey);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new AiRequestError('TRANSCRIPTION_TIMEOUT', 'The transcription took too long. Please try again or type your brief.');
      }
      throw new AiRequestError('TRANSCRIPTION_UNAVAILABLE', 'Could not reach the transcription service. Please try again or type your brief.');
    } finally {
      clearTimeout(timeout);
    }

    if (!raw.ok) {
      throw new AiRequestError('TRANSCRIPTION_FAILED', 'The recording could not be transcribed. Please try again or type your brief.');
    }

    const text = (raw.payload as { text?: string } | null)?.text?.trim() ?? '';

    if (input.feature) {
      // OpenAI's transcription response carries no token/usage breakdown to
      // report -- lib/ai/usage-tracker.ts's estimateCostUsd special-cases
      // the 'stylist-brief-transcription' feature to a flat per-clip
      // estimate instead, matching the backend's own approach.
      input.onUsage?.({ feature: input.feature, model });
    }

    return { text };
  },

  /**
   * Lists the model ids actually available to the stored API key/account
   * via GET /v1/models -- lets Settings show "✓ available" / "✗ not
   * found" against the configured models instead of only discovering a
   * problem the next time a real sketch generation fails.
   */
  async listModels(): Promise<string[]> {
    const apiKey = await requireApiKey();
    const response = await fetch(`${OPENAI_BASE_URL}/v1/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(payload?.data)) {
      const message = payload?.error?.message ?? payload?.error ?? 'Unknown OpenAI error';
      throw new AiRequestError('OPENAI_MODELS_LIST_FAILED', `Could not list available models. (HTTP ${response.status}: ${message})`);
    }
    return payload.data.map((m: { id: string }) => m.id).filter((id: unknown): id is string => typeof id === 'string');
  },
};
