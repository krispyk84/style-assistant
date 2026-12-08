// Ported alongside closet-outfit-resolution.ts as part of porting closet
// outfit generation on-device (local-first migration). Pure zod/JSON-schema
// construction, zero DB dependency -- previously backend-only in
// backend/src/modules/closet/closet.schemas.ts.

import { z } from 'zod';
import { FRAGRANCE_VIBE_OPTIONS, FRAGRANCE_VIBE_SCHEMA_DESCRIPTION } from '../fragrances/fragrance-types.js';
import type { ChoiceOutfit } from './closet-outfit-resolution.js';

// ── Help Me Pick (LLM picks today's anchor) ───────────────────────────────────

export const helpMePickResponseSchema = z.object({
  itemId: z.string(),
  reason: z.string(),
});

export const HELP_ME_PICK_JSON_SCHEMA = {
  name: 'help_me_pick_response',
  schema: {
    type: 'object' as const,
    properties: {
      itemId: { type: 'string', description: 'The id of the selected closet item' },
      reason: { type: 'string', description: 'One sentence explaining why this piece is the right anchor today' },
    },
    required: ['itemId', 'reason'],
    additionalProperties: false,
  },
  strict: true,
};

// ── Generate 5 Outfits (closet-only) ──────────────────────────────────────────
// Item selection is shortlist-constrained: each slot's shortlist (real,
// formality-appropriate closet items only — closet-outfit-builder.ts) is
// injected as a JSON-schema `enum` per slot, so the model can only return an
// id that was actually offered for that slot. The exact slot set is dynamic
// per request (weather-gated layering/outerwear, closet-dependent slot
// availability), hence the schema builder functions below instead of a
// single static export.

const closetOutfitChoiceItemSchema = z.object({
  index: z.number(),
  title: z.string().min(1),
  whyItWorks: z.string().min(1),
  chosenIds: z.record(z.string(), z.string().nullable()),
  accessoryIds: z.array(z.string()).default([]),
  /** The outfit's own aesthetic, classified against the fixed fragrance-vibe taxonomy — used to pick a fragrance that actually matches this look's character, not just its weather/formality. */
  primaryVibe: z.enum(FRAGRANCE_VIBE_OPTIONS),
});

export const closetOutfitsChoiceResponseSchema = z.object({
  outfits: z.array(closetOutfitChoiceItemSchema).min(1),
});

// WP1 (Dec 2026): the static schema above is looser than the generation-time
// JSON schema — `chosenIds` is an unconstrained record, so an invalid model
// response (an id never offered for its slot) parses cleanly and only fails
// later in the resolver, silently resolving to zero outfits. This builder
// mirrors buildClosetOutfitsChoiceJsonSchema /
// buildClosetOutfitVariationsChoiceJsonSchema exactly (same slots, same
// required-ness, same per-slot enums, same accessory enum), so an invalid
// response fails fast at parse time with OPENAI_SCHEMA_MISMATCH instead.
// Optional slots stay genuinely optional: nullable in the JSON schema, in
// this zod schema, in the resolver, and in the framework display.
// includePrimaryVibe is true for generateOutfits and false for variations —
// the static schema wrongly required primaryVibe for BOTH, while the
// variations JSON schema forbids it (additionalProperties: false), so a
// valid variations response could never parse. The builder fixes that
// latent mismatch by construction.
function enumSchema(ids: string[]): z.ZodType<string> {
  // z.enum requires a non-empty tuple — fail closed when nothing was
  // offered for the slot (no value is valid) rather than weakening the
  // constraint. Callers only pass slots with ≥1 candidate, so this is a
  // defensive guard, not a reachable path.
  return ids.length > 0 ? z.enum(ids as [string, ...string[]]) : z.never();
}

export function buildClosetOutfitsChoiceResponseSchema(params: {
  slots: string[];
  requiredSlots: string[];
  idsBySlot: Record<string, string[]>;
  accessoryIds: string[];
  includePrimaryVibe: boolean;
  // The return type is annotated as ZodType<{ outfits: ChoiceOutfit[] }> —
  // the runtime validation is strictly stronger than that type (the
  // enum-constrained chosenIds are a subset of Record<string, string|null>),
  // so a successful parse genuinely satisfies ChoiceOutfit, but zod's
  // inferred type for the dynamically-built object is too loose
  // ({[x: string]: any}) for the call sites to use directly.
}): z.ZodType<{ outfits: ChoiceOutfit[] }> {
  const requiredSet = new Set(params.requiredSlots);
  const chosenIdsShape: Record<string, z.ZodTypeAny> = {};
  for (const slot of params.slots) {
    const ids = params.idsBySlot[slot] ?? [];
    chosenIdsShape[slot] = requiredSet.has(slot) ? enumSchema(ids) : z.union([enumSchema(ids), z.null()]);
  }
  const accessorySchema =
    params.accessoryIds.length > 0
      ? z.array(z.enum(params.accessoryIds as [string, ...string[]])).max(4)
      : z.array(z.string()).max(0);
  const itemShape: Record<string, z.ZodTypeAny> = {
    index: z.number(),
    title: z.string().min(1),
    whyItWorks: z.string().min(1),
    chosenIds: z.object(chosenIdsShape),
    accessoryIds: accessorySchema,
  };
  if (params.includePrimaryVibe) {
    itemShape.primaryVibe = z.enum(FRAGRANCE_VIBE_OPTIONS);
  }
  // Cast is type-level only: the runtime schema above is the
  // enum-constrained one; see the doc comment on the return type.
  return z.object({ outfits: z.array(z.object(itemShape)).min(1) }) as unknown as z.ZodType<{ outfits: ChoiceOutfit[] }>;
}

// Builds the chosenIds property schema for a slot: required slots must
// resolve to a real id (enum-constrained), optional slots may resolve to
// null (the model's explicit "this slot doesn't apply here" choice) —
// OpenAI strict mode requires every key present in `required`, so "optional"
// is expressed as a nullable value rather than an absent key.
function chosenIdSlotSchema(ids: string[], required: boolean): Record<string, unknown> {
  return required ? { type: 'string', enum: ids } : { type: ['string', 'null'], enum: [...ids, null] };
}

/**
 * `slots`: ordered slot keys to offer in every outfit's chosenIds (only
 * slots with at least one shortlist candidate should be passed).
 * `requiredSlots`: subset of `slots` that must resolve to a real id — the
 * rest may resolve to null.
 * `idsBySlot`: the exact real ids allowed for each slot — enforced via enum.
 * `accessoryIds`: the exact real ids allowed for the multi-pick "Additional
 * Accessories" pool (belt/scarf/tie/socks) — 0 to 4 chosen at once.
 */
export function buildClosetOutfitsChoiceJsonSchema(params: {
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
    name: 'closet_outfits_choice_response',
    schema: {
      type: 'object' as const,
      properties: {
        outfits: {
          type: 'array',
          // minItems is deliberately 1, not params.count: the system prompt
          // explicitly permits returning fewer than the requested count when
          // the wardrobe can't support that many genuinely distinct,
          // well-coordinated outfits — the schema must allow that honest
          // answer rather than forcing a padded, near-duplicate response.
          minItems: 1,
          maxItems: params.count,
          items: {
            type: 'object',
            properties: {
              index: { type: 'number', description: '0-based outfit index' },
              title: { type: 'string', description: 'A short, evocative outfit title' },
              whyItWorks: { type: 'string', description: 'One sentence on why this exact combination works' },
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
            required: ['index', 'title', 'whyItWorks', 'chosenIds', 'accessoryIds', 'primaryVibe'],
            additionalProperties: false,
          },
        },
      },
      required: ['outfits'],
      additionalProperties: false,
    },
    strict: true,
  };
}

/** Same shape, for the variant-swap flow — up to 5 variants, not exactly 5. */
export function buildClosetOutfitVariationsChoiceJsonSchema(params: {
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
    name: 'closet_outfit_variations_choice_response',
    schema: {
      type: 'object' as const,
      properties: {
        outfits: {
          type: 'array',
          minItems: 1,
          maxItems: params.maxCount,
          items: {
            type: 'object',
            properties: {
              index: { type: 'number', description: '0-based variant index' },
              title: { type: 'string', description: 'A short, evocative outfit title' },
              whyItWorks: { type: 'string', description: 'One sentence on why this exact combination (including the swap) works' },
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
            required: ['index', 'title', 'whyItWorks', 'chosenIds', 'accessoryIds'],
            additionalProperties: false,
          },
        },
      },
      required: ['outfits'],
      additionalProperties: false,
    },
    strict: true,
  };
}
