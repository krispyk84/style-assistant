// Local-first migration: ported verbatim from backend/src/ai/costs.ts (now
// a re-export shim) so the on-device usage tracker computes costUsd with
// the identical pricing table instead of hardcoding 0.
//
// gpt-4o-mini: $0.15 / 1M input tokens, $0.60 / 1M output tokens (verified current as of 2026-09)
// gpt-image-1 / gpt-image-1-mini were retired 2026-10-23 and replaced by
// gpt-image-2.6-flare/sunburst (and the 2.5 generation before them) --
// per-image cost is token-based ($5/M text input, $8/M image input, $30/M
// image output tokens, same rate for 2.5 and 2.6). The 1024x1024 figures
// below are from OpenAI's published per-quality output-token counts; the
// 1024x1536/1536x1024 figures are ESTIMATED by applying the same ~1.4x
// scaling factor the old gpt-image-1-mini table showed between those
// sizes (OpenAI doesn't publish a non-square breakdown) -- this is a
// display estimate for the in-app usage dashboard, not a billing source
// of truth; verify against the OpenAI dashboard if precision matters.

export type AiFeature =
  | 'outfit-generation'
  | 'tier-regeneration'
  | 'outfit-sketch'
  | 'closet-analyze'
  | 'closet-describe'
  | 'anchor-sketch-describe'
  | 'closet-match'
  | 'closet-sketch'
  | 'closet-analyse'
  | 'closet-fit-check'
  | 'compatibility-check'
  | 'selfie-review'
  | 'second-opinion'
  | 'outfit-chat'
  | 'help-me-pick'
  | 'trip-generation'
  | 'trip-sketch'
  | 'haircut-generation'
  | 'trend-sketch'
  | 'color-swatch-sketch'
  | 'stylist-tier-inference'
  | 'stylist-brief-transcription'
  | 'trip-itinerary-extraction'
  | 'fragrance-classify'
  | 'fragrance-describe'
  | 'fragrance-profile'
  | 'fragrance-sketch'
  | 'product-import';

const TEXT_INPUT_COST_PER_TOKEN = 0.15 / 1_000_000;
const TEXT_OUTPUT_COST_PER_TOKEN = 0.60 / 1_000_000;

// Per-image USD prices indexed by `${size}:${quality}`, one table per model
// — shared by every GPT Image 2.5/2.6 variant (Flare and Sunburst both
// bill at the same per-token rate -- the model only changes
// speed/consistency, not price).
const GPT_IMAGE_2_COST_TABLE = {
  '1024x1024:low':    0.006,
  '1024x1024:medium': 0.013,
  '1024x1024:high':   0.053,
  '1024x1024:xhigh':  0.094,
  '1024x1024:max':    0.211,
  '1024x1536:low':    0.008,
  '1024x1536:medium': 0.018,
  '1024x1536:high':   0.074,
  '1024x1536:xhigh':  0.131,
  '1024x1536:max':    0.295,
  '1536x1024:low':    0.008,
  '1536x1024:medium': 0.018,
  '1536x1024:high':   0.074,
  '1536x1024:xhigh':  0.131,
  '1536x1024:max':    0.295,
};
const IMAGE_COST_TABLE_BY_MODEL: Record<string, Record<string, number>> = {
  'gpt-image-2.6-flare': GPT_IMAGE_2_COST_TABLE,
  'gpt-image-2.6-sunburst': GPT_IMAGE_2_COST_TABLE,
  'gpt-image-2.5-flare': GPT_IMAGE_2_COST_TABLE,
  'gpt-image-2.5-sunburst': GPT_IMAGE_2_COST_TABLE,
};
// Used only when the model itself isn't in the table above (unrecognized
// override) — the 1024x1536 medium price, since that's this app's
// overwhelmingly common real case (both garment and outfit sketches
// render in that aspect ratio).
const IMAGE_COST_FALLBACK = 0.018;

export function calcTextCost(inputTokens: number, outputTokens: number): number {
  return inputTokens * TEXT_INPUT_COST_PER_TOKEN + outputTokens * TEXT_OUTPUT_COST_PER_TOKEN;
}

export function calcImageCost(model: string, size: string, quality: string): number {
  const resolvedQuality = quality === 'auto' ? 'medium' : quality;
  const resolvedSize = size === 'auto' ? '1024x1024' : size;
  const table = IMAGE_COST_TABLE_BY_MODEL[model];
  return table?.[`${resolvedSize}:${resolvedQuality}`] ?? IMAGE_COST_FALLBACK;
}

// Flat per-request cost estimate for voice transcription (OpenAI's
// per-minute audio pricing isn't something a caller can know without
// probing the file) — good enough for the AI-usage dashboard to reflect
// that a call happened; not intended as a precise billing reconciliation.
// Matches backend/src/modules/stylist-brief/stylist-brief.service.ts's own
// ESTIMATED_COST_USD_PER_CLIP exactly.
export const TRANSCRIPTION_COST_PER_CLIP_USD = 0.006;
