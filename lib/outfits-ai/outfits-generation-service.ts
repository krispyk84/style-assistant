// On-device port of backend/src/modules/outfits/outfits.service.ts's
// generateOutfits/regenerateTier/pruneOutfitHistory, as part of the
// local-first migration's "Create a Look" cutover -- the app's core
// tiered outfit-generation flow. Reuses domain/ai-prompts/outfits.prompts.ts
// (system/user prompt builders, fully shared, zero changes needed),
// domain/outfits/outfits.schemas.ts (response schemas + dynamic JSON schema
// builders), domain/outfits/outfits-prompt-builders.ts (anchor
// normalization/dedup), and domain/outfits/closet-only-resolution.ts
// (closetOnly item-selection shortlists + id resolution, shared with the
// backend's own outfits.service.ts since Phase 1 of this migration).
//
// Two backend integrations are deliberately NOT wired here, for the same
// reason as every other domain this migration has already ported (closet
// outfit generation, favourites/week-plan): neither has an on-device data
// source to draw from.
//   - Style guide retrieval (RAG over an admin-uploaded style guide) --
//     always passed as undefined; every prompt builder already handles
//     this gracefully with its own fallback text.
//   - Seasonal fashion trends + fragrance recommendations -- always null/[]
//     for the same reason as the closet-outfit-generation port.
//
// Sketches are generated SEQUENTIALLY and SYNCHRONOUSLY per tier, not via
// the backend's job/poll pattern (tier-sketch.service.ts's
// queueSketchesForOutfit) -- that pattern exists only for Render's
// ephemeral filesystem and shared-process concurrency limits, neither
// applicable on-device. sketchStatus still flows through 'pending' ->
// 'ready'/'failed' in the persisted row purely so the existing frontend
// polling hooks (useResultsPolling.ts etc.) stay harmless no-ops rather
// than needing changes -- by the time generateOutfits/regenerateTier
// resolves, the UI already has 'ready', so polling never actually fires.

import { openAiClient } from '@/lib/ai/openai-client';
import { classifyGenerationError } from '@/lib/generation-errors';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { imageUriFor } from '@/lib/images/local-image-store';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import type { ProfileRow } from '@/lib/db/repositories/profiles.repository';
import { getClosetItems } from '@/lib/db/repositories/closet-items.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { loadOwnedFragrancesLocally, scoreLoadedFragrancesLocally } from '@/lib/fragrances-ai/load-owned-fragrances';
import {
  upsertGeneratedOutfit,
  findGeneratedOutfit,
  findHistoryRequestIdsBeyondLimit,
  findProtectedRequestIds,
  deleteOutfitsByRequestIds,
  type LocalOutfitResponse,
  type LocalTierRecommendation,
  type LocalAnchorItem,
} from '@/lib/db/repositories/outfits.repository';
import {
  buildTierRoleShortlists,
  resolveClosetOnlyRecommendation,
  type TierRoleIdSets,
  type ClosetOnlyItem,
} from '@/domain/outfits/closet-only-resolution';
import { weatherGates } from '@/domain/closet/closet-taxonomy';
import type { ClosetOutfitSlotShortlists } from '@/domain/ai-prompts/closet-outfits.prompts';
import {
  buildGenerateOutfitsInstructions,
  buildGenerateOutfitsUserPrompt,
  buildRegenerateTierInstructions,
  buildRegenerateTierUserPrompt,
} from '@/domain/ai-prompts/outfits.prompts';
import { getNormalizedAnchorItems, getCanonicalAnchorDescription, deduplicateKeyPieces } from '@/domain/outfits/outfits-prompt-builders';
import {
  tieredOutfitGenerationSchema,
  buildTieredOutfitGenerationJsonSchema,
  singleTierRegenerationSchema,
  buildSingleTierRegenerationJsonSchema,
  closetOnlyTieredOutfitGenerationSchema,
  buildClosetOnlyTieredOutfitGenerationJsonSchema,
  closetOnlySingleTierRegenerationSchema,
  buildClosetOnlySingleTierRegenerationJsonSchema,
  type TieredOutfitGeneration,
} from '@/domain/outfits/outfits.schemas';
import { resolveAnchorDescriptionForSketch } from './anchor-description-service';
import { generateTierSketchLocally } from './tier-sketch-service';
import type { GenerateOutfitsRequest, OutfitTierSlug, StylistId } from '@/domain/contracts/outfits.contracts';

const CANONICAL_TIERS: OutfitTierSlug[] = ['business', 'smart-casual', 'casual'];
export const HISTORY_RETENTION_LIMIT = 50;

// LocalOutfitResponse's anchor path fields store the RELATIVE storage key
// (lib/images/local-image-store.ts's convention) -- imageUriFor resolves it
// to an absolute file:// URI before localImageToDataUrl's `new File(uri)`
// call, which requires one. Idempotent on an already-absolute URI, so this
// is also safe to call on a request's freshly-uploaded anchor image before
// it's ever been persisted.
function resolveAnchorImageDataUrl(imageUrl: string): string | null {
  if (imageUrl.startsWith('data:')) return imageUrl;
  return localImageToDataUrl(imageUriFor(imageUrl));
}

// Same resolution pattern as the anchor image above, for the user's own
// saved identity-reference photo (Settings/Profile). Returns null when no
// headshot is saved — callers fall back to the existing generic subject
// brief exactly as before; this is purely additive.
function resolveHeadshotDataUrl(profile: ProfileRow | null): string | null {
  if (!profile?.headshotImagePath) return null;
  if (profile.headshotImagePath.startsWith('data:')) return profile.headshotImagePath;
  return localImageToDataUrl(imageUriFor(profile.headshotImagePath));
}

function profileToSubject(profile: ProfileRow | null) {
  return {
    gender: profile?.gender ?? null,
    bodyType: profile?.bodyType ?? null,
    fitTendency: profile?.fitTendency ?? null,
    heightCm: profile?.heightCm ?? null,
    weightKg: profile?.weightKg ?? null,
    weightDistribution: profile?.weightDistribution ?? null,
    skinTone: profile?.skinTone ?? null,
    hairColor: profile?.hairColor ?? null,
  };
}

/** Generates every tier sketch in this response sequentially, writing status/path onto each recommendation in place. Mirrors tier-sketch.service.ts's queueSketchesForOutfit, made synchronous. */
async function generateSketchesForOutfit(response: LocalOutfitResponse, profile: ProfileRow | null, onUsage?: OnUsage): Promise<void> {
  const { description: anchorItemDescription, antiDrift, colorMetadata } = await resolveAnchorDescriptionForSketch(
    response,
    resolveAnchorImageDataUrl,
    onUsage,
  );
  const headshotDataUrl = resolveHeadshotDataUrl(profile);
  const { buildSubjectRenderingBrief } = await import('@/domain/closet/body-type-severity');
  const { block: subjectBrief } = buildSubjectRenderingBrief({
    ...profileToSubject(profile),
    hasIdentityReference: Boolean(headshotDataUrl),
  });

  for (const recommendation of response.recommendations) {
    await generateSketchForRecommendation(response.requestId, anchorItemDescription, antiDrift, colorMetadata, subjectBrief, recommendation, onUsage, headshotDataUrl);
  }
}

async function generateSketchForRecommendation(
  requestId: string,
  anchorItemDescription: string,
  anchorAntiDrift: string | null,
  colorMetadata: Awaited<ReturnType<typeof resolveAnchorDescriptionForSketch>>['colorMetadata'],
  subjectBrief: string,
  recommendation: LocalTierRecommendation,
  onUsage?: OnUsage,
  headshotDataUrl?: string | null,
): Promise<void> {
  try {
    const sketch = await generateTierSketchLocally(requestId, anchorItemDescription, anchorAntiDrift, colorMetadata, subjectBrief, recommendation, onUsage, headshotDataUrl);
    recommendation.sketchStatus = 'ready';
    recommendation.sketchImagePath = sketch.imagePath;
  } catch (error) {
    console.error('[outfits] tier sketch generation failed', { requestId, tier: recommendation.tier, error });
    recommendation.sketchStatus = 'failed';
    recommendation.sketchImagePath = null;
    // WP5: store the classified message, not the raw error — the parser
    // embeds raw provider text ("(HTTP …: …)") in image-failure messages,
    // and this string renders verbatim as GeneratedSketchPanel's failedDetail.
    recommendation.sketchErrorMessage = classifyGenerationError(error).message;
  }
}

function toLocalAnchorItems(items: GenerateOutfitsRequest['anchorItems']): LocalAnchorItem[] | undefined {
  return items?.map((item) => ({ description: item.description, imagePath: item.imageUrl ?? null }));
}

export async function generateOutfitsLocally(
  input: GenerateOutfitsRequest,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<LocalOutfitResponse> {
  const selectedTiers = CANONICAL_TIERS.filter((tier) => input.selectedTiers.includes(tier));
  const tiersToGenerate = input.generateOnlyTier ? selectedTiers.filter((t) => t === input.generateOnlyTier) : selectedTiers;
  const anchorItems = getNormalizedAnchorItems(input);
  const profile = await getProfile(database);
  const vibeKeywords = input.vibeKeywords?.trim() || null;
  const ownedFragrances = await loadOwnedFragrancesLocally(database);

  const closetItems = input.closetOnly ? await getClosetItems(database) : [];
  const itemsById = new Map((closetItems as ClosetOnlyItem[]).map((item) => [item.id, item]));
  const temperatureC = input.weatherContext?.apparentTemperatureC ?? input.weatherContext?.temperatureC ?? null;

  const shortlistsByTier: Record<string, ClosetOutfitSlotShortlists> = {};
  const idSetsByTier: Record<string, TierRoleIdSets> = {};
  if (input.closetOnly) {
    for (const tier of tiersToGenerate) {
      const { includeThermalLayer, includeOuterwear } = weatherGates(temperatureC, tier);
      const { forPrompt, idSets } = buildTierRoleShortlists({
        closetItems: closetItems as ClosetOnlyItem[],
        tier,
        includeThermalLayer,
        includeOuterwear,
        includeHat: !!input.includeHat,
        includeBag: !!input.includeBag,
      });
      shortlistsByTier[tier] = forPrompt;
      idSetsByTier[tier] = idSets;
    }
  }

  const userContent: Array<{ type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail?: 'low' | 'high' | 'auto' }> = [
    {
      type: 'input_text',
      text: buildGenerateOutfitsUserPrompt(
        { ...input, anchorItems, selectedTiers: tiersToGenerate, anchorItemDescription: getCanonicalAnchorDescription(input) },
        profile,
        undefined,
        null,
        input.closetOnly ? shortlistsByTier : undefined,
      ),
    },
  ];
  for (const item of anchorItems) {
    const dataUrl = item.imageUrl ? resolveAnchorImageDataUrl(item.imageUrl) : null;
    if (dataUrl) userContent.push({ type: 'input_image', image_url: dataUrl, detail: 'high' });
  }

  const instructions = buildGenerateOutfitsInstructions(tiersToGenerate, profile?.gender, input.closetOnly, input.stylistId);
  const modelConfig = await resolveModelConfig();

  let recommendationMap: Map<OutfitTierSlug, TieredOutfitGeneration['recommendations'][number]>;

  if (input.closetOnly) {
    const unionRoleIds = { keyPieces: [] as string[], shoes: [] as string[], accessories: [] as string[] };
    for (const idSets of Object.values(idSetsByTier)) {
      unionRoleIds.keyPieces.push(...idSets.keyPieces);
      unionRoleIds.shoes.push(...idSets.shoes);
      unionRoleIds.accessories.push(...idSets.accessories);
    }

    const aiOutput = await openAiClient.createStructuredResponse({
      schema: closetOnlyTieredOutfitGenerationSchema,
      jsonSchema: { name: 'tiered_outfit_generation_closet_only', schema: buildClosetOnlyTieredOutfitGenerationJsonSchema(unionRoleIds, tiersToGenerate.length) },
      instructions,
      userContent,
      model: modelConfig.textModel,
      feature: 'outfit-generation',
      onUsage,
    });

    recommendationMap = new Map(
      aiOutput.recommendations.map((recommendation) => [
        recommendation.tier,
        resolveClosetOnlyRecommendation(recommendation, idSetsByTier[recommendation.tier]!, itemsById, closetItems as ClosetOnlyItem[]),
      ]),
    );
  } else {
    const aiOutput = await openAiClient.createStructuredResponse({
      schema: tieredOutfitGenerationSchema,
      jsonSchema: { name: 'tiered_outfit_generation', schema: buildTieredOutfitGenerationJsonSchema() },
      instructions,
      userContent,
      model: modelConfig.textModel,
      feature: 'outfit-generation',
      onUsage,
    });
    recommendationMap = new Map(aiOutput.recommendations.map((recommendation) => [recommendation.tier, recommendation]));
  }

  const response: LocalOutfitResponse = {
    requestId: input.requestId,
    status: 'completed',
    generatedAt: new Date().toISOString(),
    input: {
      anchorItems: toLocalAnchorItems(anchorItems),
      anchorItemDescription: getCanonicalAnchorDescription(input),
      vibeKeywords: input.vibeKeywords?.trim() || undefined,
      anchorImagePath: input.anchorImageUrl ?? anchorItems[0]?.imageUrl ?? null,
      photoPending: input.photoPending,
      selectedTiers,
      weatherContext: input.weatherContext ?? null,
      manualSeason: input.manualSeason ?? null,
      hemisphere: input.hemisphere,
      region: input.region,
      includeBag: input.includeBag ?? false,
      includeHat: input.includeHat ?? false,
      closetOnly: input.closetOnly ?? false,
      additionalDetails: input.additionalDetails?.trim() || undefined,
      trendiness: input.trendiness,
      fragranceVariety: input.fragranceVariety,
      stylistId: input.stylistId,
    },
    recommendations: tiersToGenerate.map((tier) => {
      const recommendation = recommendationMap.get(tier);
      if (!recommendation) {
        throw new Error(`The AI provider did not return the ${tier} recommendation.`);
      }
      const anchorText = recommendation.anchorItem.trim() || getCanonicalAnchorDescription(input);
      return {
        tier,
        title: recommendation.title,
        anchorItem: anchorText,
        keyPieces: deduplicateKeyPieces(recommendation.keyPieces, anchorText),
        shoes: recommendation.shoes,
        accessories: recommendation.accessories,
        fitNotes: recommendation.fitNotes,
        whyItWorks: recommendation.whyItWorks,
        stylingDirection: recommendation.stylingDirection,
        detailNotes: recommendation.detailNotes,
        sketchStatus: 'pending' as const,
        sketchImagePath: null,
        variantIndex: 0,
        closetItemIds: 'closetItemIds' in recommendation ? recommendation.closetItemIds : undefined,
        framework: 'framework' in recommendation ? recommendation.framework : undefined,
        fragranceRecommendations: scoreLoadedFragrancesLocally(ownedFragrances, {
          season: input.weatherContext?.season,
          temperatureC: input.weatherContext?.temperatureC,
          formalityTier: tier,
          outfitVibe: recommendation.primaryVibe,
          varietyLevel: input.fragranceVariety,
        }),
      };
    }),
  };

  await generateSketchesForOutfit(response, profile, onUsage);
  await upsertGeneratedOutfit(response, database);
  pruneOutfitHistoryLocally(database).catch((error) => console.error('[outfits] history prune failed', error));
  return response;
}

export async function regenerateTierLocally(
  requestId: string,
  tier: OutfitTierSlug,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<LocalOutfitResponse> {
  const existing = await findGeneratedOutfit(requestId, database);
  if (!existing) {
    throw new Error('No outfit request exists for the provided id.');
  }

  const currentRecommendation = existing.recommendations.find((item) => item.tier === tier);
  const nextVariantIndex = (currentRecommendation?.variantIndex ?? 0) + 1;
  const profile = await getProfile(database);
  const ownedFragrances = await loadOwnedFragrancesLocally(database);
  const anchorItems = getNormalizedAnchorItems({
    anchorItems: existing.input.anchorItems?.map((item) => ({ description: item.description, imageUrl: item.imagePath ?? undefined })),
    anchorItemDescription: existing.input.anchorItemDescription,
    anchorImageId: undefined,
    anchorImageUrl: existing.input.anchorImagePath ?? undefined,
  });

  const closetItems = existing.input.closetOnly ? await getClosetItems(database) : [];
  const itemsById = new Map((closetItems as ClosetOnlyItem[]).map((item) => [item.id, item]));

  let shortlists: ClosetOutfitSlotShortlists | undefined;
  let idSets: TierRoleIdSets | undefined;
  if (existing.input.closetOnly) {
    const temperatureC = (existing.input.weatherContext as { apparentTemperatureC?: number; temperatureC?: number } | null)?.apparentTemperatureC
      ?? (existing.input.weatherContext as { temperatureC?: number } | null)?.temperatureC ?? null;
    const { includeThermalLayer, includeOuterwear } = weatherGates(temperatureC, tier);
    const built = buildTierRoleShortlists({
      closetItems: closetItems as ClosetOnlyItem[],
      tier,
      includeThermalLayer,
      includeOuterwear,
      includeHat: !!existing.input.includeHat,
      includeBag: !!existing.input.includeBag,
    });
    shortlists = built.forPrompt;
    idSets = built.idSets;
  }

  // buildRegenerateTierUserPrompt's `existing` param expects the backend's
  // OutfitResponse shape (anchorImageUrl/anchorItems[].imageUrl, not this
  // repository's anchorImagePath/imagePath naming) -- remapped explicitly
  // here rather than force-cast, so the prompt's "hasAnchorImage"/"hasImage"
  // text stays accurate instead of silently reading as false.
  const existingForPrompt: Parameters<typeof buildRegenerateTierUserPrompt>[0]['existing'] = {
    ...existing,
    input: {
      ...existing.input,
      anchorImageUrl: existing.input.anchorImagePath ?? undefined,
      anchorItems: existing.input.anchorItems?.map((item) => ({ description: item.description, imageUrl: item.imagePath ?? undefined })),
    },
  } as unknown as Parameters<typeof buildRegenerateTierUserPrompt>[0]['existing'];

  const userContent: Array<{ type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail?: 'low' | 'high' | 'auto' }> = [
    {
      type: 'input_text',
      text: buildRegenerateTierUserPrompt({
        profile,
        existing: existingForPrompt,
        tier,
        styleGuideContext: undefined,
        seasonalTrends: null,
        shortlists,
      }),
    },
  ];
  for (const item of anchorItems) {
    const dataUrl = item.imageUrl ? resolveAnchorImageDataUrl(item.imageUrl) : null;
    if (dataUrl) userContent.push({ type: 'input_image', image_url: dataUrl, detail: 'high' });
  }

  // The stored input keeps stylistId as a plain string (rawResponse JSON
  // snapshot); it was a StylistId when saved, so this narrows it back.
  const instructions = buildRegenerateTierInstructions(profile?.gender, existing.input.closetOnly, existing.input.stylistId as StylistId | undefined);
  const modelConfig = await resolveModelConfig();

  let regeneratedRecommendation: TieredOutfitGeneration['recommendations'][number];

  if (existing.input.closetOnly && idSets) {
    const aiOutput = await openAiClient.createStructuredResponse({
      schema: closetOnlySingleTierRegenerationSchema,
      jsonSchema: { name: 'single_tier_regeneration_closet_only', schema: buildClosetOnlySingleTierRegenerationJsonSchema({ keyPieces: [...idSets.keyPieces], shoes: [...idSets.shoes], accessories: [...idSets.accessories] }) },
      instructions,
      userContent,
      model: modelConfig.textModel,
      feature: 'tier-regeneration',
      onUsage,
    });
    regeneratedRecommendation = resolveClosetOnlyRecommendation(aiOutput.recommendation, idSets, itemsById, closetItems as ClosetOnlyItem[]);
  } else {
    const aiOutput = await openAiClient.createStructuredResponse({
      schema: singleTierRegenerationSchema,
      jsonSchema: { name: 'single_tier_regeneration', schema: buildSingleTierRegenerationJsonSchema() },
      instructions,
      userContent,
      model: modelConfig.textModel,
      feature: 'tier-regeneration',
      onUsage,
    });
    regeneratedRecommendation = aiOutput.recommendation;
  }

  const anchorText = regeneratedRecommendation.anchorItem.trim() || existing.input.anchorItemDescription;
  const newRecommendation: LocalTierRecommendation = {
    tier,
    title: regeneratedRecommendation.title,
    anchorItem: anchorText,
    keyPieces: deduplicateKeyPieces(regeneratedRecommendation.keyPieces, anchorText),
    shoes: regeneratedRecommendation.shoes,
    accessories: regeneratedRecommendation.accessories,
    fitNotes: regeneratedRecommendation.fitNotes,
    whyItWorks: regeneratedRecommendation.whyItWorks,
    stylingDirection: regeneratedRecommendation.stylingDirection,
    detailNotes: regeneratedRecommendation.detailNotes,
    sketchStatus: 'pending',
    sketchImagePath: null,
    variantIndex: nextVariantIndex,
    closetItemIds: 'closetItemIds' in regeneratedRecommendation ? regeneratedRecommendation.closetItemIds : undefined,
    framework: 'framework' in regeneratedRecommendation ? regeneratedRecommendation.framework : undefined,
    // D15: fragrance picks are part of the tier's composition — re-score
    // them from the original request's inputs instead of wiping the tier's
    // picks (the previous `[]` silently dropped them on every regenerate).
    fragranceRecommendations: scoreLoadedFragrancesLocally(ownedFragrances, {
      season: (existing.input.weatherContext as GenerateOutfitsRequest['weatherContext'])?.season,
      temperatureC: (existing.input.weatherContext as GenerateOutfitsRequest['weatherContext'])?.temperatureC,
      formalityTier: tier,
      outfitVibe: regeneratedRecommendation.primaryVibe,
      varietyLevel: existing.input.fragranceVariety,
    }),
  };

  const mergedResponse: LocalOutfitResponse = {
    ...existing,
    generatedAt: new Date().toISOString(),
    recommendations: existing.recommendations.map((r) => (r.tier === tier ? newRecommendation : r)),
  };

  // D15: regenerate through the SAME preamble first generation uses —
  // vision-derived anchor description + anti-drift + color lock, the real
  // subject brief (with hasIdentityReference), and the headshot — instead
  // of the null/'' sketch inputs that silently produced a generic-figure
  // sketch with no anchor fidelity. Same one vision call as a fresh
  // generation, not a new generation stage. Only the regenerated tier is
  // sketched; siblings are untouched.
  await generateSketchesForOutfit({ ...mergedResponse, recommendations: [newRecommendation] }, profile, onUsage);
  await upsertGeneratedOutfit({ ...mergedResponse, recommendations: [newRecommendation] }, database);
  return findGeneratedOutfit(existing.requestId, database) as Promise<LocalOutfitResponse>;
}

/**
 * Deletes history beyond HISTORY_RETENTION_LIMIT, skipping anything
 * currently favourited or assigned to a week day. Safe to call repeatedly
 * — a delete of an already-deleted id is a no-op.
 */
export async function pruneOutfitHistoryLocally(database: AnyVestureDb, keep: number = HISTORY_RETENTION_LIMIT): Promise<number> {
  const beyondLimit = await findHistoryRequestIdsBeyondLimit(keep, database);
  if (beyondLimit.length === 0) return 0;
  const protectedIds = await findProtectedRequestIds(beyondLimit, database);
  const toDelete = beyondLimit.filter((id) => !protectedIds.has(id));
  if (toDelete.length === 0) return 0;
  return deleteOutfitsByRequestIds(toDelete, database);
}
