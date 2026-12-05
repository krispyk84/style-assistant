// Local-first migration: favourited "Create a Look" (tier/trip-generation)
// outfits now live in lib/db's savedOutfits table (source='create-a-look'),
// not AsyncStorage -- this file keeps its exact public function
// names/signatures so every existing call site (app/(app)/useFavouritesData.ts,
// useHomeData.ts, useWeekPlan.ts, useWeekPlanActions.ts, useHistoryActions.ts,
// app/results/*) needed zero changes beyond this file's own internals.
//
// The old dual-write/reconciliation machinery (markActive/markDeleted,
// the fire-and-forget reconcileSavedOutfits() trigger, the "reconciliation-
// only" single-record helpers) is gone -- this database IS the source of
// truth now, there is no remote copy left to reconcile against for this
// domain (see lib/db/schema.ts's header comment, point #4).

import { db } from '@/lib/db/client';
import {
  getSavedOutfitsBySource,
  upsertSavedOutfit,
  softDeleteSavedOutfit,
} from '@/lib/db/repositories/saved-outfits.repository';
import type { SavedOutfitRow } from '@/lib/db/repositories/saved-outfits.repository';
import { appConfig } from '@/constants/config';
import { stripLegacySketchImageData } from '@/lib/outfit-utils';
import type { CreateLookInput, LookAnchorItem, LookRecommendation } from '@/types/look-request';
import type { SavedOutfit } from '@/types/style';

const SOURCE = 'create-a-look';

// generation 0 uses the legacy format for backward compatibility with existing saved outfits.
// generation > 0 appends :gN to create a distinct slot per regeneration.
export function buildSavedOutfitId(requestId: string, tier: LookRecommendation['tier'], generation = 0) {
  return generation === 0 ? `${requestId}:${tier}` : `${requestId}:${tier}:g${generation}`;
}

function buildStableSavedSketchUri(requestId: string, tier: LookRecommendation['tier']) {
  if (appConfig.useMockServices || !appConfig.apiBaseUrl) {
    return null;
  }

  return `${appConfig.apiBaseUrl}/outfits/${requestId}/sketch/${tier}`;
}

function normalizeAnchorItems(input: CreateLookInput): LookAnchorItem[] {
  if (Array.isArray(input.anchorItems) && input.anchorItems.length) {
    return input.anchorItems;
  }

  if (input.anchorItemDescription || input.anchorImage || input.uploadedAnchorImage) {
    return [
      {
        id: 'anchor-primary',
        description: input.anchorItemDescription ?? '',
        image: input.anchorImage ?? null,
        uploadedImage: input.uploadedAnchorImage ?? null,
      },
    ];
  }

  return [];
}

function normalizeSavedOutfit(savedOutfit: SavedOutfit): SavedOutfit {
  return {
    ...savedOutfit,
    input: {
      ...savedOutfit.input,
      anchorItems: normalizeAnchorItems(savedOutfit.input),
    },
    recommendation: {
      ...savedOutfit.recommendation,
      sketchImageUrl: buildStableSavedSketchUri(savedOutfit.requestId, savedOutfit.recommendation.tier)
        ?? savedOutfit.recommendation.sketchImageUrl ?? null,
    },
  };
}

function toFrontend(row: SavedOutfitRow): SavedOutfit {
  return normalizeSavedOutfit({
    id: row.id,
    requestId: row.requestId,
    savedAt: row.savedAt.toISOString(),
    input: row.input as CreateLookInput,
    recommendation: row.recommendation as LookRecommendation,
  });
}

export async function loadSavedOutfits(): Promise<SavedOutfit[]> {
  const rows = await getSavedOutfitsBySource(SOURCE, db);
  return rows.map(toFrontend);
}

export async function saveSavedOutfit(input: CreateLookInput, recommendation: LookRecommendation, requestId: string, generation = 0) {
  const id = buildSavedOutfitId(requestId, recommendation.tier, generation);
  const now = new Date();
  const normalizedRecommendation = {
    ...stripLegacySketchImageData(recommendation),
    sketchImageUrl: buildStableSavedSketchUri(requestId, recommendation.tier) ?? recommendation.sketchImageUrl ?? null,
  };

  await upsertSavedOutfit(
    { id, requestId, source: SOURCE, input, recommendation: normalizedRecommendation, savedAt: now, deletedAt: null },
    db,
  );

  return normalizeSavedOutfit({ id, requestId, savedAt: now.toISOString(), input, recommendation: normalizedRecommendation });
}

export async function deleteSavedOutfit(savedOutfitId: string) {
  await softDeleteSavedOutfit(savedOutfitId, db);
  return loadSavedOutfits();
}

/**
 * Bulk-persists an already-loaded, already-mutated list -- used only for
 * useFavouritesData.ts's "hydrate any outfit whose sketch was pending at
 * save time" background refresh, not for any reconciliation/cloud-pull
 * purpose (that whole pattern is gone, see this file's header comment).
 */
export async function replaceSavedOutfits(savedOutfits: SavedOutfit[]) {
  const normalized = savedOutfits.map(normalizeSavedOutfit);
  for (const outfit of normalized) {
    await upsertSavedOutfit(
      {
        id: outfit.id,
        requestId: outfit.requestId,
        source: SOURCE,
        input: outfit.input,
        recommendation: outfit.recommendation,
        savedAt: new Date(outfit.savedAt),
        deletedAt: null,
      },
      db,
    );
  }
  return normalized;
}
