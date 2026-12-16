// Project Rotation Package 6 — the generation-pipeline pool filter
// (ROTATION_AVAILABILITY_CONTRACT.md's enforcement point #1). Composes
// domain/closet/garment-availability.ts's FULL ten-state resolver (not
// the minimal resolveAvailability/scopeClosetItemsToAvailability pair,
// which deliberately reads only the two care-projection columns and
// therefore can't see a wear-threshold-driven "mandatory care
// outstanding" state that never wrote availabilityStatus at all — see
// that file's own module comment) so a generation pool filter correctly
// excludes BOTH kinds of unavailability: an explicit sent-out/manual-
// override status, and a garment that has simply crossed its mandatory
// wear threshold with no care task queued yet.
//
// Eligibility is NOT resolveDetailedAvailability's own `isAvailableNow`
// alone: a garment currently sent out but expected back on/before the
// generation's intended wear date resolves to `available-future`
// (isAvailableNow: false, by that function's own "right now" framing) —
// eligible for THAT date's generation, never for "right now". This
// module's eligibility rule is `isAvailableNow || state ===
// 'available-future'`, which is the one place that distinction actually
// matters for a pool filter (every other caller of the detailed resolver
// — captioning, the planned-outfit conflict detector — wants the raw
// verdict, not a collapsed boolean).

import {
  resolveDetailedAvailability,
  type DetailedAvailabilityInput,
  type DetailedAvailabilityState,
} from '@/domain/closet/garment-availability';
import {
  resolveGarmentGroupForCategory,
  getCareProfile,
  getEffectiveCareProfile,
  isPrimaryCareStepMandatory,
  type CarePreferenceOverrides,
} from '@/domain/closet/garment-care-defaults';

export type GenerationAvailabilityItem = {
  id: string;
  category?: string | null;
  availabilityStatus?: string | null;
  expectedAvailableAt?: string | null;
  manualAvailabilityOverride?: string | null;
  wearsSinceClean?: number | null;
  lastWornAt?: unknown;
  lastCleanedAt?: unknown;
  wearsBeforeCleanOverride?: number | null;
};

/** Mirrors lib/garment-care/care-service.ts's own private effectiveWearsBeforeClean — individual override wins, else the category (or dress-shirt-preference-adjusted) default. Duplicated rather than imported since that helper isn't exported; keep the two in sync if either changes. */
function effectiveWearsBeforeClean(item: GenerationAvailabilityItem, groupKey: string | null, preferences: CarePreferenceOverrides): number | null {
  if (item.wearsBeforeCleanOverride != null) return item.wearsBeforeCleanOverride;
  return getEffectiveCareProfile(groupKey, preferences).defaultWearsBeforeClean ?? getCareProfile(groupKey).defaultWearsBeforeClean;
}

function toDetailedAvailabilityInput(item: GenerationAvailabilityItem, preferences: CarePreferenceOverrides): DetailedAvailabilityInput {
  const groupKey = resolveGarmentGroupForCategory(item.category);
  const profile = getEffectiveCareProfile(groupKey, preferences);
  return {
    availabilityStatus: item.availabilityStatus,
    expectedAvailableAt: item.expectedAvailableAt,
    manualAvailabilityOverride: item.manualAvailabilityOverride,
    wearsSinceClean: item.wearsSinceClean,
    lastWornAt: item.lastWornAt,
    lastCleanedAt: item.lastCleanedAt,
    effectiveWearsBeforeClean: effectiveWearsBeforeClean(item, groupKey, preferences),
    primaryCareStepMandatory: isPrimaryCareStepMandatory(profile),
  };
}

/**
 * Whether a garment is eligible for a generation targeting `forWearDateKey`
 * (defaults to `asOfDateKey` — "generate for right now", every on-demand
 * pipeline's case today; only Week/trip-day planning ever has a genuinely
 * different future date). See module comment for why this is
 * `isAvailableNow || state === 'available-future'`, not `isAvailableNow`
 * alone.
 */
export function isGenerationEligible(
  item: GenerationAvailabilityItem,
  asOfDateKey: string,
  forWearDateKey?: string,
  preferences: CarePreferenceOverrides = {},
): boolean {
  const verdict = resolveDetailedAvailability(toDetailedAvailabilityInput(item, preferences), asOfDateKey, forWearDateKey);
  return verdict.isAvailableNow || verdict.state === 'available-future';
}

/**
 * Restricts a loaded (and already wardrobe-scoped — compose AFTER
 * scopeClosetItemsToWardrobe, same C04 order) closet pool to
 * generation-eligible items. Mirrors scopeClosetItemsToWardrobe's own
 * shape: filter once at the source, so every downstream shortlist/
 * fallback/required-slot-fill step draws from the already-filtered pool
 * — there is no second, wider pool anywhere downstream to fall back to.
 */
export function scopeGenerationItemsToAvailability<TItem extends GenerationAvailabilityItem>(
  items: TItem[],
  asOfDateKey: string,
  forWearDateKey?: string,
  preferences: CarePreferenceOverrides = {},
): TItem[] {
  return items.filter((item) => isGenerationEligible(item, asOfDateKey, forWearDateKey, preferences));
}

/**
 * Project Rotation Package 6, Workstream A/B, enforcement point 2 (the
 * garment-matching/captioning concern — ROTATION_AVAILABILITY_CONTRACT.md's
 * point 2). Returns the matched item's full detailed state, "right now"
 * (no forWearDateKey — captioning an already-generated recommendation is
 * always a present-tense question, unlike the pool filter above). Never
 * excludes an unavailable item from matching (that would silently produce
 * a worse match for a piece the user does still own) — this is read-only,
 * for a caller to render as an ADDITIONAL, textually-distinct caption
 * state, never collapsed into the existing ownership/match-source
 * captions (CLAUDE.md's own explicit rule).
 *
 * Deliberately omits the Decision 2 dress-shirt-mandatory-pressing
 * preference (unlike the generation-pool functions above) — this would
 * require threading an async loadAppSettings() call into what is today a
 * synchronous, render-time function shared by every LookResultCardView
 * caller; a category-default read is an acceptable simplification for a
 * DISPLAY hint, never for the hard generation gate above. Flagged
 * explicitly in the Package 6 report, not silently decided.
 *
 * NOT yet wired into any rendering component (GarmentTile.tsx's
 * provenanceCaption) in this pass — see the Package 6 report for why:
 * actually surfacing a new caption state is a UI-design decision this
 * pass's "no production UI integration" boundary defers to a future
 * package. This function exists so that UI work has a stable, already-
 * tested data source to build on.
 */
export function resolveDisplayAvailabilityState(item: GenerationAvailabilityItem, asOfDateKey: string): DetailedAvailabilityState {
  return resolveDetailedAvailability(toDetailedAvailabilityInput(item, {}), asOfDateKey).state;
}
