// Local-first migration: ported verbatim from
// backend/src/modules/trips/trips.schemas.ts (now a re-export shim) so the
// on-device app's own trip-day generation port shares one definition with
// the backend, same treatment outfits.schemas.ts already got.

import { z } from 'zod';

import { FRAGRANCE_VIBE_OPTIONS, FRAGRANCE_VIBE_SCHEMA_DESCRIPTION } from '../fragrances/fragrance-types.js';

export const tripDaySchema = z.object({
  dayIndex:    z.number().int().min(0),
  date:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title:       z.string().min(1),
  dayType:     z.enum(['travel_day', 'sightseeing', 'business', 'meeting', 'dinner_out', 'beach_pool', 'adventure', 'wedding_event', 'relaxed', 'conference']),
  rationale:   z.string().min(1),
  pieces:      z.array(z.string().min(1)).min(2).max(5),
  shoes:       z.string().min(1),
  bag:         z.string().nullable(),
  accessories: z.array(z.string().min(1)).max(3),
  contextTags: z.array(z.string().min(1)).min(1).max(4),
  /** The day's own aesthetic, classified against the fixed fragrance-vibe taxonomy — drives fragrance pairing. Optional: this schema is shared with regenerate-day, whose JSON schema doesn't ask for it (that flow doesn't score fragrances). */
  primaryVibe: z.enum(FRAGRANCE_VIBE_OPTIONS).optional(),
  // Set only for "From My Closet" (fullCloset) days — real closet item ids
  // the pieces above resolve to. Absent for guided/anchors days.
  closetItemIds: z.array(z.string()).optional(),
});

export const tripOutfitsResponseSchema = z.object({
  days: z.array(tripDaySchema).min(1).max(14),
});

export const regenerateDayResponseSchema = z.object({ day: tripDaySchema });

const tripAnchorInputSchema = z.object({
  slotId:      z.string().optional(),
  label:       z.string().min(1),
  category:    z.string().min(1),
  source:      z.enum(['closet', 'camera', 'library', 'ai_suggested']),
  closetItemId: z.string().optional(),
  uploadedImageId: z.string().optional(),
  imageUrl:    z.string().optional(),
  rationale:   z.string().optional(),
});

export const generateTripOutfitsSchema = z.object({
  tripId:       z.string().min(1),
  profileId:    z.string().optional(),
  anchors:      z.array(tripAnchorInputSchema).optional(),
  anchorMode:   z.enum(['guided', 'auto', 'manual', 'fullCloset']).optional(),
  destination:  z.string().min(1),
  country:      z.string().min(1),
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  returnDate:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  travelParty:  z.string().min(1),
  purposes:     z.array(z.string()).default([]),
  climateLabel: z.string().min(1),
  avgHighC:     z.number().optional(),
  avgLowC:      z.number().optional(),
  tempBand:     z.string().optional(),
  precipChar:   z.string().optional(),
  packingTag:   z.string().optional(),
  dressSeason:  z.string().optional(),
  activities:   z.string().optional(),
  dressCode:    z.string().optional(),
  styleVibe:    z.string().min(1),
  willSwim:     z.boolean(),
  fancyNights:  z.boolean(),
  workoutClothes: z.boolean(),
  laundryAccess: z.enum(['Yes', 'No', 'Unsure']),
  shoesCount:   z.string().min(1),
  jacketsCount: z.string().optional(),
  usedOuterwear: z.array(z.string()).optional(),
  usedFootwear: z.array(z.string()).optional(),
  usedAnchorItemIds: z.array(z.string()).optional(),
  carryOnOnly:  z.boolean(),
  rewearOk:     z.boolean().optional(),
  specialNeeds: z.string().optional(),
  itineraryDays: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), summary: z.string().min(1) })).optional(),
  generateOnlyDayIndex: z.number().int().min(0).optional(),
  previousDaysSummary: z.array(z.string()).optional(),
  formalityTier: z.enum(['casual', 'smart-casual', 'business']).optional(),
  fragranceVariety: z.number().min(0).max(100).optional(),
});

export const generateTripDaySketchSchema = z.object({
  destination:  z.string().min(1),
  dayTitle:     z.string().min(1),
  climateLabel: z.string().default(''),   // optional — empty string is fine
  pieces:       z.array(z.string().min(1)).min(1),
  shoes:        z.string().min(1),
  accessories:  z.array(z.string()).default([]),
  bag:          z.string().nullable().optional(),
  profileId:    z.string().optional(),
});

export const regenerateTripDaySchema = z.object({
  tripId:        z.string().min(1),
  dayIndex:      z.number().int().min(0),
  date:          z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dayType:       z.enum(['travel_day', 'sightseeing', 'business', 'meeting', 'dinner_out', 'beach_pool', 'adventure', 'wedding_event', 'relaxed', 'conference']),
  destination:   z.string().min(1),
  country:       z.string().min(1),
  climateLabel:  z.string().default(''),
  avgHighC:      z.number().optional(),
  avgLowC:       z.number().optional(),
  activities:    z.string().optional(),
  dressCode:     z.string().optional(),
  styleVibe:     z.string().min(1),
  purposes:      z.array(z.string()).default([]),
  previousPieces: z.array(z.string()).default([]),
  previousShoes:  z.string().optional(),
  profileId:     z.string().optional(),
  // Set when the day being regenerated was originally built in "From My
  // Closet" mode — keeps the replacement day closet-constrained too, instead
  // of silently falling back to freeform (non-owned) generation.
  isFullCloset:  z.boolean().optional(),
  formalityTier: z.enum(['casual', 'smart-casual', 'business']).optional(),
});

export const generateTripDayVariantsSchema = z.object({
  tripId:        z.string().min(1),
  dayIndex:      z.number().int().min(0),
  date:          z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dayType:       z.enum(['travel_day', 'sightseeing', 'business', 'meeting', 'dinner_out', 'beach_pool', 'adventure', 'wedding_event', 'relaxed', 'conference']),
  formalityTier: z.enum(['casual', 'smart-casual', 'business']).optional(),
  destination:   z.string().min(1),
  country:       z.string().min(1),
  climateLabel:  z.string().default(''),
  avgHighC:      z.number().optional(),
  avgLowC:       z.number().optional(),
  activities:    z.string().optional(),
  dressCode:     z.string().optional(),
  styleVibe:     z.string().min(1),
  purposes:      z.array(z.string()).default([]),
  // Real closet item ids to keep unchanged, and the 1-2 ids the user tapped to swap out.
  keepItemIds:   z.array(z.string()).default([]),
  swapItemIds:   z.array(z.string()).min(1).max(2),
  profileId:     z.string().optional(),
});

export const tripDayVariantsResponseSchema = z.object({
  variants: z.array(tripDaySchema).min(1).max(5),
});

// ── fullCloset day "shape" + choice (item selection is shortlist-
// constrained — see closet-outfit-builder.ts's buildOutfitSlotShortlists,
// applied per-day in trips.service.ts) ────────────────────────────────────────

const dayTypeEnum = z.enum(['travel_day', 'sightseeing', 'business', 'meeting', 'dinner_out', 'beach_pool', 'adventure', 'wedding_event', 'relaxed', 'conference']);
const formalityTierEnum = z.enum(['casual', 'smart-casual', 'business']);

export const tripDayShapeSchema = z.object({
  dayIndex: z.number().int().min(0),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dayType: dayTypeEnum,
  // Explicit per-day formality — the model decides this directly (informed
  // by dayType AND any user-supplied override in ADDITIONAL USER DETAILS,
  // e.g. "smart casual on non-business days") rather than it being rigidly
  // derived from dayType alone, which can't express a user's explicit
  // day-specific formality request.
  formalityTier: formalityTierEnum,
  contextTags: z.array(z.string().min(1)).min(1).max(4),
});

export const tripDayShapeResponseSchema = z.object({
  days: z.array(tripDayShapeSchema).min(1).max(14),
});

const tripDayChoiceItemSchema = z.object({
  index: z.number(),
  title: z.string().min(1),
  rationale: z.string().min(1),
  chosenIds: z.record(z.string(), z.string().nullable()),
  accessoryIds: z.array(z.string()).default([]),
  /** The day's own aesthetic, classified against the fixed fragrance-vibe taxonomy — drives fragrance pairing. Optional: this schema is shared with the variant-swap flow, whose JSON schema doesn't ask for it. */
  primaryVibe: z.enum(FRAGRANCE_VIBE_OPTIONS).optional(),
});

export const tripDayChoiceResponseSchema = z.object({
  days: z.array(tripDayChoiceItemSchema).min(1),
});

// Builds the chosenIds property schema for a slot: required slots must
// resolve to a real id (enum-constrained), optional slots may resolve to
// null (the model's explicit "this slot doesn't apply here" choice) —
// OpenAI strict mode requires every key present in `required`, so "optional"
// is expressed as a nullable value rather than an absent key.
function chosenIdSlotSchema(ids: string[], required: boolean): Record<string, unknown> {
  return required ? { type: 'string', enum: ids } : { type: ['string', 'null'], enum: [...ids, null] };
}

/**
 * `slots`: ordered slot keys to offer in every day's chosenIds (only slots
 * with at least one shortlist candidate should be passed).
 * `requiredSlots`: subset of `slots` that must resolve to a real id — the
 * rest may resolve to null.
 * `idsBySlot`: the exact real ids allowed for each slot — enforced via enum.
 * `accessoryIds`: the exact real ids allowed for the multi-pick "Additional
 * Accessories" pool (belt/scarf/tie/socks) — 0 to 4 chosen at once.
 */
export function buildTripDayChoiceJsonSchema(params: {
  slots: string[];
  requiredSlots: string[];
  idsBySlot: Record<string, string[]>;
  accessoryIds: string[];
  count: number;
}) {
  const requiredSet = new Set(params.requiredSlots);
  const chosenIdsProperties: Record<string, unknown> = {};
  for (const slot of params.slots) {
    chosenIdsProperties[slot] = chosenIdSlotSchema(params.idsBySlot[slot] ?? [], requiredSet.has(slot));
  }
  return {
    name: 'trip_day_choice_response',
    schema: {
      type: 'object' as const,
      properties: {
        days: {
          type: 'array',
          minItems: params.count,
          maxItems: params.count,
          items: {
            type: 'object',
            properties: {
              index: { type: 'number', description: 'The day index this entry chooses for, matching the input' },
              title: { type: 'string', description: 'A short, evocative day title' },
              rationale: { type: 'string', description: 'One to two sentences on why this exact combination works for this day' },
              chosenIds: {
                type: 'object',
                properties: chosenIdsProperties,
                required: params.slots,
                additionalProperties: false,
              },
              accessoryIds: {
                type: 'array',
                items: { type: 'string', enum: params.accessoryIds },
                maxItems: 4,
                description: 'Additional accessories (belt/scarf/tie/socks) — 0 or more, only if they genuinely add to the look.',
              },
              primaryVibe: {
                type: 'string',
                enum: [...FRAGRANCE_VIBE_OPTIONS],
                description: FRAGRANCE_VIBE_SCHEMA_DESCRIPTION,
              },
            },
            required: ['index', 'title', 'rationale', 'chosenIds', 'accessoryIds', 'primaryVibe'],
            additionalProperties: false,
          },
        },
      },
      required: ['days'],
      additionalProperties: false,
    },
    strict: true,
  };
}

/** Same shape, for the variant-swap flow — up to 5 variants, not exactly count. */
export function buildTripDayVariantsChoiceJsonSchema(params: {
  slots: string[];
  requiredSlots: string[];
  idsBySlot: Record<string, string[]>;
  accessoryIds: string[];
  maxCount: number;
}) {
  const requiredSet = new Set(params.requiredSlots);
  const chosenIdsProperties: Record<string, unknown> = {};
  for (const slot of params.slots) {
    chosenIdsProperties[slot] = chosenIdSlotSchema(params.idsBySlot[slot] ?? [], requiredSet.has(slot));
  }
  return {
    name: 'trip_day_variants_choice_response',
    schema: {
      type: 'object' as const,
      properties: {
        days: {
          type: 'array',
          minItems: 1,
          maxItems: params.maxCount,
          items: {
            type: 'object',
            properties: {
              index: { type: 'number', description: '0-based variant index' },
              title: { type: 'string', description: 'A short, evocative day title' },
              rationale: { type: 'string', description: 'One to two sentences on why this exact combination (including the swap) works' },
              chosenIds: {
                type: 'object',
                properties: chosenIdsProperties,
                required: params.slots,
                additionalProperties: false,
              },
              accessoryIds: {
                type: 'array',
                items: { type: 'string', enum: params.accessoryIds },
                maxItems: 4,
                description: 'Additional accessories (belt/scarf/tie/socks) — 0 or more, only if they genuinely add to the look.',
              },
            },
            required: ['index', 'title', 'rationale', 'chosenIds', 'accessoryIds'],
            additionalProperties: false,
          },
        },
      },
      required: ['days'],
      additionalProperties: false,
    },
    strict: true,
  };
}

// Partial update: caller sends the day's current full item list plus the
// desired hat/bag state — mirrors closet.validation.ts's
// updateClosetOutfitAccessoriesSchema for the trip-day equivalent.
export const updateTripDayAccessoriesSchema = z.object({
  itemIds: z.array(z.string()).min(2),
  dayType: dayTypeEnum,
  formalityTier: z.enum(['casual', 'smart-casual', 'business']).optional(),
  includeHat: z.boolean(),
  includeBag: z.boolean(),
});
