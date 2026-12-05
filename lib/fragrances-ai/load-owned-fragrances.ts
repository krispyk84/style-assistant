// On-device port of backend/src/modules/fragrances/fragrance-recommendation-integration.ts,
// as part of the local-first migration's secondary style features phase.
// Closes a gap left open by the Create a Look and Trips ports earlier in
// this migration (both of which stubbed fragranceRecommendations to []
// since no on-device fragrance repository existed yet) -- now that
// lib/db/repositories/fragrances.repository.ts exists, this glue lets
// outfit/trip generation produce real fragrance recommendations on-device.
//
// Same division of labor as the backend: the pure recommender
// (domain/fragrances/fragrance-recommendation.ts) stays free of DB/AI
// dependencies; this file is the one allowed to touch the repository.

import { listUserFragrances } from '@/lib/db/repositories/fragrances.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { imageUriFor } from '@/lib/images/local-image-store';
import {
  recommendFragrances,
  type OwnedFragrance,
  type RecommendationContext,
  type ScorableFragrance,
} from '@/domain/fragrances/fragrance-recommendation';
import type { FragranceRecommendationDto } from '@/domain/contracts/outfits.contracts';

/** Effective profile = user override over catalog, field by field — never mutates the shared catalog row itself. */
function applyOverrides(fragrance: ScorableFragrance, overrides: unknown): ScorableFragrance {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return fragrance;
  const o = overrides as Partial<ScorableFragrance>;
  return {
    ...fragrance,
    concentration: o.concentration ?? fragrance.concentration,
    topNotes: o.topNotes ?? fragrance.topNotes,
    middleNotes: o.middleNotes ?? fragrance.middleNotes,
    baseNotes: o.baseNotes ?? fragrance.baseNotes,
    mainAccords: o.mainAccords ?? fragrance.mainAccords,
    primaryVibe: o.primaryVibe ?? fragrance.primaryVibe,
    secondaryVibes: o.secondaryVibes ?? fragrance.secondaryVibes,
    seasonality: o.seasonality ?? fragrance.seasonality,
    dayNight: o.dayNight ?? fragrance.dayNight,
    formality: o.formality ?? fragrance.formality,
  };
}

export type LoadedFragrances = {
  owned: OwnedFragrance[];
  bottleSketchByUserFragranceId: Map<string, string | null>;
};

/**
 * One efficient query for the user's owned fragrances — call ONCE per
 * generation request, even when scoring multiple outfits/tiers/days from
 * it (see scoreLoadedFragrancesLocally). Empty-inventory callers get an
 * empty `owned` array back rather than a special case to handle.
 */
export async function loadOwnedFragrancesLocally(database: AnyVestureDb): Promise<LoadedFragrances> {
  const rows = await listUserFragrances(database);

  const owned: OwnedFragrance[] = rows.map((row) => {
    const base: ScorableFragrance = {
      id: row.fragrance.id,
      brand: row.fragrance.brand,
      name: row.fragrance.name,
      concentration: row.fragrance.concentration,
      topNotes: row.fragrance.topNotes as string[] | null,
      middleNotes: row.fragrance.middleNotes as string[] | null,
      baseNotes: row.fragrance.baseNotes as string[] | null,
      mainAccords: row.fragrance.mainAccords as { name: string; weight: number }[] | null,
      primaryVibe: row.fragrance.primaryVibe,
      secondaryVibes: row.fragrance.secondaryVibes as string[] | null,
      seasonality: row.fragrance.seasonality as Record<string, number> | null,
      dayNight: row.fragrance.dayNight as Record<string, number> | null,
      formality: row.fragrance.formality as Record<string, number> | null,
    };
    return {
      userFragranceId: row.id,
      isSignature: row.isSignature,
      currentVolumeMl: row.currentVolumeMl,
      fragrance: applyOverrides(base, row.profileOverrides),
    };
  });

  return {
    owned,
    bottleSketchByUserFragranceId: new Map(rows.map((row) => [row.id, row.bottleSketchImagePath])),
  };
}

/**
 * Pure, synchronous scoring against an already-loaded inventory — safe to
 * call once per tier/day/look/outfit without re-querying. Returns up to 3
 * distinct recommendations, fewer only when the eligible inventory itself
 * is smaller than 3.
 */
export function scoreLoadedFragrancesLocally(loaded: LoadedFragrances, context: RecommendationContext): FragranceRecommendationDto[] {
  if (loaded.owned.length === 0) return [];

  return recommendFragrances({ ownedFragrances: loaded.owned, context }).map((recommendation) => {
    const sketchPath = loaded.bottleSketchByUserFragranceId.get(recommendation.userFragranceId) ?? null;
    return {
      ...recommendation,
      bottleSketchUrl: sketchPath ? imageUriFor(sketchPath) : null,
    };
  });
}
