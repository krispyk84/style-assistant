// Project Rotation Package 3 — garment care defaults. Pure, no RN/DB
// dependency (same spirit as lib/garment-illustration.ts), keyed off the
// EXISTING garment-group taxonomy (lib/closet-match-taxonomy.ts's
// GARMENT_GROUPS/CATEGORY_TO_GROUP) rather than a second classification
// system — the precedent wardrobe-field-groups.ts and garment-illustration.ts
// already set (see CLAUDE.md). ROTATION_DATA_MODEL.md §2's garment-care-
// defaults module, now actually implemented.
//
// Every profile is a deliberate, per-category decision about what can
// safely be laundered/steamed — never a blanket assumption. A category
// with no entry below falls through to DEFAULT_CARE_PROFILE, which
// performs NO automatic care (defaultWearsBeforeClean: null, no steps):
// an unmapped garment is never silently assumed washable.

import { CATEGORY_TO_GROUP } from '@/lib/closet-match-taxonomy';

export type CareMethod = 'home-laundry' | 'home-steam' | 'professional-press' | 'professional-dry-clean' | 'air-out' | 'none';

export type CareStepDefault = {
  taskType: CareMethod;
  /** Required before the garment is considered "ready to wear" again — vs. optional (user may manually override and wear it anyway). */
  mandatory: boolean;
  /** Captured onto care_tasks.resets_wear_counter at task-creation time, never recomputed later (ROTATION_DATA_MODEL.md §2's "steam care without resetting cleaning counters" requirement). */
  resetsWearCounter: boolean;
};

export type GarmentCareProfile = {
  /** null = never auto-flag this group for care (accessories, or anything genuinely unmapped). */
  defaultWearsBeforeClean: number | null;
  /** Ordered, independently completable steps — e.g. [home-laundry, professional-press] for "launder then press." Empty = no automatic care ("No automatic care" per the Package 3 authorization's care-action list). */
  steps: readonly CareStepDefault[];
};

/** Garment groups this app never auto-creates care tasks for, by default — watches, bags, and other accessories (Package 3 authorization: "Do not create care tasks for watches, bags or other accessories by default"). A MANUAL queueCareTask call is still always allowed for any garment, regardless of group — this only gates automatic creation. */
export const ACCESSORY_GARMENT_GROUPS: ReadonlySet<string> = new Set(['watch', 'bag', 'belt', 'tie', 'scarf', 'hat', 'sunglasses']);

const NONE_PROFILE: GarmentCareProfile = { defaultWearsBeforeClean: null, steps: [] };

export const DEFAULT_CARE_PROFILE: GarmentCareProfile = NONE_PROFILE;

export const GARMENT_CARE_PROFILES: Record<string, GarmentCareProfile> = {
  suit: { defaultWearsBeforeClean: 3, steps: [{ taskType: 'professional-dry-clean', mandatory: true, resetsWearCounter: true }] },
  blazer: { defaultWearsBeforeClean: 4, steps: [{ taskType: 'professional-dry-clean', mandatory: true, resetsWearCounter: true }] },
  coat: { defaultWearsBeforeClean: 10, steps: [{ taskType: 'professional-dry-clean', mandatory: false, resetsWearCounter: true }] },
  vest: { defaultWearsBeforeClean: 5, steps: [{ taskType: 'professional-dry-clean', mandatory: false, resetsWearCounter: true }] },
  trousers: { defaultWearsBeforeClean: 3, steps: [{ taskType: 'home-laundry', mandatory: true, resetsWearCounter: true }] },
  denim: { defaultWearsBeforeClean: 5, steps: [{ taskType: 'home-laundry', mandatory: true, resetsWearCounter: true }] },
  shorts: { defaultWearsBeforeClean: 3, steps: [{ taskType: 'home-laundry', mandatory: true, resetsWearCounter: true }] },
  // Dress shirt → launder at home → (optional) professional pressing → ready to wear —
  // the Package 3 authorization's own named multi-step example.
  shirt: {
    defaultWearsBeforeClean: 1,
    steps: [
      { taskType: 'home-laundry', mandatory: true, resetsWearCounter: true },
      { taskType: 'professional-press', mandatory: false, resetsWearCounter: false },
    ],
  },
  polo: { defaultWearsBeforeClean: 1, steps: [{ taskType: 'home-laundry', mandatory: true, resetsWearCounter: true }] },
  tee: { defaultWearsBeforeClean: 1, steps: [{ taskType: 'home-laundry', mandatory: true, resetsWearCounter: true }] },
  socks: { defaultWearsBeforeClean: 1, steps: [{ taskType: 'home-laundry', mandatory: true, resetsWearCounter: true }] },
  knitwear: {
    defaultWearsBeforeClean: 4,
    steps: [
      { taskType: 'home-steam', mandatory: false, resetsWearCounter: false },
      { taskType: 'home-laundry', mandatory: true, resetsWearCounter: true },
    ],
  },
  cardigan: { defaultWearsBeforeClean: 4, steps: [{ taskType: 'home-laundry', mandatory: true, resetsWearCounter: true }] },
  hoodie: { defaultWearsBeforeClean: 3, steps: [{ taskType: 'home-laundry', mandatory: true, resetsWearCounter: true }] },
  jacket: { defaultWearsBeforeClean: 6, steps: [{ taskType: 'home-steam', mandatory: false, resetsWearCounter: false }] },
  sneakers: { defaultWearsBeforeClean: 8, steps: [{ taskType: 'air-out', mandatory: false, resetsWearCounter: false }] },
  loafers: NONE_PROFILE,
  boots: NONE_PROFILE,
  formal_shoes: NONE_PROFILE,
  // Accessories — "no automatic care" by category default, per ACCESSORY_GARMENT_GROUPS above.
  watch: NONE_PROFILE,
  bag: NONE_PROFILE,
  belt: NONE_PROFILE,
  tie: NONE_PROFILE,
  scarf: NONE_PROFILE,
  hat: NONE_PROFILE,
  sunglasses: NONE_PROFILE,
};

/** Maps a stored ClosetItem.category to its garment-group key, reusing the closet-matching engine's own taxonomy — null when the category isn't mapped (falls through to DEFAULT_CARE_PROFILE). */
export function resolveGarmentGroupForCategory(category: string | null | undefined): string | null {
  if (!category) return null;
  return CATEGORY_TO_GROUP[category] ?? null;
}

export function getCareProfile(garmentGroupKey: string | null): GarmentCareProfile {
  if (!garmentGroupKey) return DEFAULT_CARE_PROFILE;
  return GARMENT_CARE_PROFILES[garmentGroupKey] ?? DEFAULT_CARE_PROFILE;
}

/** Whether a garment's group is excluded from AUTOMATIC care-task creation by default (manual queueCareTask calls are never blocked by this). */
export function isAccessoryGarmentGroup(garmentGroupKey: string | null): boolean {
  return garmentGroupKey != null && ACCESSORY_GARMENT_GROUPS.has(garmentGroupKey);
}

/** Whether the profile's PRIMARY (first) step is mandatory — the signal the availability resolver uses to distinguish "mandatory care outstanding" from "optional care due, still wearable" once a garment's wear count crosses its threshold. */
export function isPrimaryCareStepMandatory(profile: GarmentCareProfile): boolean {
  return profile.steps[0]?.mandatory ?? false;
}

/** Whether a specific step within a profile is mandatory — used by `skipOptionalCareStep` to refuse skipping a mandatory step. Distinct from `isPrimaryCareStepMandatory`, which only ever asks about the first step. */
export function isCareStepMandatory(profile: GarmentCareProfile, taskType: CareMethod): boolean {
  return profile.steps.find((s) => s.taskType === taskType)?.mandatory ?? false;
}

/**
 * Project Rotation Package 5, Decision 2 — Karim needs to configure
 * "professional pressing is mandatory after home laundering" for HIS
 * dress shirts specifically, without hardcoding it as a global constant
 * in `GARMENT_CARE_PROFILES.shirt` (which would apply to every user) and
 * without mutating any individual garment's stored `careMethodOverride`.
 * `preferences.dressShirtMandatoryPressing` (read from
 * `lib/app-settings-storage.ts` by the caller, never imported here —
 * this module stays a pure, settings-free data layer, same as
 * `getCareProfile` itself) flips ONLY the shirt profile's
 * `professional-press` step to mandatory when set; every other category,
 * and the shirt profile's other step, are untouched. Unset (the default)
 * returns the exact same profile `getCareProfile` would.
 */
export type CarePreferenceOverrides = {
  dressShirtMandatoryPressing?: boolean;
};

export function getEffectiveCareProfile(garmentGroupKey: string | null, preferences: CarePreferenceOverrides = {}): GarmentCareProfile {
  const base = getCareProfile(garmentGroupKey);
  if (garmentGroupKey !== 'shirt' || !preferences.dressShirtMandatoryPressing) return base;
  return {
    ...base,
    steps: base.steps.map((step) => (step.taskType === 'professional-press' ? { ...step, mandatory: true } : step)),
  };
}

/**
 * A garment's individual `careMethodOverride` (Package 1's column)
 * overrides the category default's PRIMARY care action — e.g. a
 * delicate "dry-clean only" cardigan the category default would
 * otherwise treat as home-launderable, or `'none'` to mark a garment as
 * never needing automatic care regardless of category. Returns the
 * category default's primary step's task type when no override is set,
 * or `'none'` for a profile with no steps at all.
 */
export function resolveEffectiveCareMethod(profile: GarmentCareProfile, careMethodOverride: CareMethod | null | undefined): CareMethod {
  return careMethodOverride ?? profile.steps[0]?.taskType ?? 'none';
}

/** The resets-wear-counter default for a given task type within a garment's profile, falling back to a method-based default (home-laundry/professional-press/professional-dry-clean reset; home-steam/air-out/none don't) when the task type isn't one of the profile's own named steps — e.g. an ad hoc task type outside the garment's usual sequence. */
export function resolveResetsWearCounter(profile: GarmentCareProfile, taskType: CareMethod): boolean {
  const step = profile.steps.find((s) => s.taskType === taskType);
  if (step) return step.resetsWearCounter;
  return taskType !== 'home-steam' && taskType !== 'air-out' && taskType !== 'none';
}
