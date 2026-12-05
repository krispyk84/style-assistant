import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().default('*'),
  // Used to verify Supabase-issued JWTs server-side (see middleware/auth.ts).
  // Same project as the frontend's EXPO_PUBLIC_SUPABASE_URL/ANON_KEY — the
  // anon key is designed to be public (it's already embedded in the shipped
  // app bundle), so it's safe as a plain env var here too.
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  API_PREFIX: z.string().default('/api'),
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_RESPONSES_MODEL: z.string().min(1).default('gpt-4o-mini'),
  /**
   * Model for the Responses API's image_generation TOOL (used when generating
   * an image conditioned on 1+ reference images) — a different capability
   * than OPENAI_RESPONSES_MODEL's plain structured-JSON usage. gpt-4.1 was
   * tried first but returned 403 "organization must be verified" on this
   * account; gpt-4o-mini is already proven accessible (used elsewhere in
   * this codebase without issue) — defaulting to it until/unless org
   * verification is completed and a more capable model is preferred.
   */
  OPENAI_IMAGE_REF_MODEL: z.string().min(1).default('gpt-4o-mini'),
  /**
   * Timeout for the image_generation-tool call above, separate from
   * OPENAI_TIMEOUT_MS. Conditioning on 2 reference images is a heavier,
   * slower request than a normal single-image sketch — Render logs showed
   * it consistently getting aborted at ~30s (OPENAI_TIMEOUT_MS's effective
   * value in this environment) before OpenAI had a chance to respond.
   * Scoped separately so this doesn't force every other AI call in the app
   * to wait longer on genuine failures.
   */
  OPENAI_IMAGE_REF_TIMEOUT_MS: z.coerce.number().int().positive().default(180000),
  /**
   * Generic image-model default, used only as the ultimate fallback by
   * openai-client.ts's generateImage() if a caller ever omits `model`
   * entirely -- every current call site passes one of the two models
   * below explicitly, so this is a defensive default rather than a value
   * actually exercised today.
   */
  OPENAI_IMAGE_MODEL: z.string().min(1).default('gpt-image-2.6-flare'),
  /**
   * Individual garment/accessory sketches (closet item sketches, paired
   * closet items). 'gpt-image-1-mini' was retired alongside 'gpt-image-1'
   * (both shut down 2026-10-23) -- gpt-image-2.6-flare is OpenAI's current
   * fast/everyday-generation model, the natural replacement for this use
   * case's cost/speed profile.
   */
  OPENAI_GARMENT_SKETCH_MODEL: z.string().min(1).default('gpt-image-2.6-flare'),
  OPENAI_GARMENT_SKETCH_QUALITY: z.enum(['low', 'medium', 'high', 'xhigh', 'max', 'auto']).default('medium'),
  /**
   * Full outfit illustrations and personalized outfit visualizations
   * (outfit tier sketches, trip day outfits, closet-outfit sketches) --
   * gpt-image-2.6-sunburst is OpenAI's current detail/consistency-focused
   * model, matching this use case's need for coherent multi-garment
   * composition over raw speed.
   */
  OPENAI_OUTFIT_SKETCH_MODEL: z.string().min(1).default('gpt-image-2.6-sunburst'),
  OPENAI_OUTFIT_SKETCH_QUALITY: z.enum(['low', 'medium', 'high', 'xhigh', 'max', 'auto']).default('high'),
  /**
   * Comma-separated, tried in order (after the call's own primary model)
   * when a model is reported unavailable/retired
   * (OPENAI_IMAGE_MODEL_UNAVAILABLE -- see openai-response-parser.ts).
   * Not a cure-all: this only recovers from "this exact model id no
   * longer exists," not from an account-specific access/verification
   * issue, which would fail identically on every model in the chain.
   */
  OPENAI_IMAGE_MODEL_FALLBACKS: z.string().default('gpt-image-2.6-flare,gpt-image-2.6-sunburst,gpt-image-2.5-flare,gpt-image-2.5-sunburst'),
  OPENAI_BASE_URL: z.string().url().default('https://api.openai.com'),
  OPENAI_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
  /** Speech-to-text for the "Ask a Stylist" voice brief — same OpenAI account/key as every other call in this file, just a different endpoint (/v1/audio/transcriptions). */
  OPENAI_TRANSCRIPTION_MODEL: z.string().min(1).default('gpt-4o-mini-transcribe'),
  OPENAI_TRANSCRIPTION_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  STYLE_GUIDE_ENABLED: z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1').default('false'),
  STYLE_GUIDE_VECTOR_STORE_ID: z.string().optional(),
  STYLE_GUIDE_SOURCE_PATH: z.string().default('style-guides/source/Esquire-2024.epub'),
  STYLE_GUIDE_MAX_RESULTS: z.coerce.number().int().positive().max(10).default(3),
  STYLE_GUIDE_SCORE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.65),
  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  STORAGE_PUBLIC_BASE_URL: z.string().url(),
  STORAGE_LOCAL_DIR: z.string().min(1),
  STORAGE_MAX_FILE_SIZE_MB: z.coerce.number().positive().default(8),
  // S3 / Cloudflare R2 (required when STORAGE_PROVIDER=s3)
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  AWS_REGION: z.string().optional(),
  AWS_S3_BUCKET: z.string().optional(),
  AWS_S3_ENDPOINT: z.string().url().optional(),
  AWS_S3_PUBLIC_BASE_URL: z.string().url().optional(),
  // Gemini image client — not used by any sketch path (those are all OpenAI
  // GPT Image models, see OPENAI_GARMENT_SKETCH_MODEL/OPENAI_OUTFIT_SKETCH_MODEL
  // above). Kept for the Haircut Planner feature, which conditions on a
  // user's uploaded photo via Gemini's multi-image-input generateContent API.
  GEMINI_IMAGE_MODEL: z.string().default('gemini-2.5-flash-image'),
  GEMINI_API_KEY: z.string().optional(),
  // Gemini text client (seasonal-trends.service.ts) — separate from the image
  // model above since structured JSON output is a text-generation feature.
  // gemini-2.5-flash was retired for new API keys (Gemini now 404s it with a
  // "no longer available to new users" message) — confirmed via production
  // logs; gemini-3.6-flash is Google's stated replacement.
  GEMINI_TEXT_MODEL: z.string().default('gemini-3.6-flash'),
});

export const env = envSchema.parse(process.env);
