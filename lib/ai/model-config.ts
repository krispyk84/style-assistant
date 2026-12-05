// Centralized AI model configuration for the BYOK path (architecture
// assessment §6) -- the single place that decides which OpenAI model and
// quality each AI call uses, instead of each call site hardcoding its own
// model id. This exists because a hardcoded model id baked into a shipped
// app can go stale in a way nothing in this codebase can detect until a
// real device hits it: the previous default for closet item sketches
// ('gpt-image-1-mini') was already retired by OpenAI (shut down
// 2026-10-23) by the time this was discovered via a real on-device
// failure ("HTTP 400, invalid_value: The model 'gpt-image-1-mini' does
// not exist.").
//
// Every field here is overridable from Settings (AI Model Configuration)
// without a code change or app rebuild -- the whole point, since model
// availability varies by OpenAI account and drifts over time in ways this
// app has no way to predict.

import { loadAppSettings, type ImageQuality } from '@/lib/app-settings-storage';

export type { ImageQuality };

export type ResolvedModelConfig = {
  /** Individual garment/accessory sketches (closet items). */
  garmentSketchModel: string;
  garmentSketchQuality: ImageQuality;
  /** Full outfit illustrations and personalized outfit visualizations (not yet ported to on-device generation -- see closet-sketch-service.ts's header comment). */
  outfitSketchModel: string;
  outfitSketchQuality: ImageQuality;
  /** Text/vision calls (closet analyze, classify, match). */
  textModel: string;
  /** Tried in order, after the primary model, when a model is reported retired/unavailable. */
  imageModelFallbacks: string[];
};

// OpenAI released GPT Image 2.6 on 2026-11-04: gpt-image-2.6-flare (fast,
// everyday generation) and gpt-image-2.6-sunburst (editing precision,
// consistency across edits) -- see OpenAI's announcement
// (https://x.com/OpenAI/status/2118124964197114039) and
// developers.openai.com/api/docs/guides/image-generation. The 2.5
// variants are kept as fallback candidates since they bill at the same
// per-token rate and were the prior generation, not yet retired.
export const BUILTIN_MODEL_DEFAULTS: ResolvedModelConfig = {
  garmentSketchModel: 'gpt-image-2.6-flare',
  garmentSketchQuality: 'medium',
  outfitSketchModel: 'gpt-image-2.6-sunburst',
  outfitSketchQuality: 'high',
  textModel: 'gpt-4o-mini',
  imageModelFallbacks: ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.5-flare', 'gpt-image-2.5-sunburst'],
};

export function parseModelList(raw: string | undefined): string[] | null {
  if (!raw?.trim()) return null;
  const parsed = raw.split(',').map((s) => s.trim()).filter(Boolean);
  return parsed.length > 0 ? parsed : null;
}

export async function resolveModelConfig(): Promise<ResolvedModelConfig> {
  const settings = await loadAppSettings();
  return {
    garmentSketchModel: settings.garmentSketchModelOverride?.trim() || BUILTIN_MODEL_DEFAULTS.garmentSketchModel,
    garmentSketchQuality: settings.garmentSketchQualityOverride || BUILTIN_MODEL_DEFAULTS.garmentSketchQuality,
    outfitSketchModel: settings.outfitSketchModelOverride?.trim() || BUILTIN_MODEL_DEFAULTS.outfitSketchModel,
    outfitSketchQuality: settings.outfitSketchQualityOverride || BUILTIN_MODEL_DEFAULTS.outfitSketchQuality,
    textModel: settings.textModelOverride?.trim() || BUILTIN_MODEL_DEFAULTS.textModel,
    imageModelFallbacks: parseModelList(settings.imageModelFallbacksOverride) ?? BUILTIN_MODEL_DEFAULTS.imageModelFallbacks,
  };
}
