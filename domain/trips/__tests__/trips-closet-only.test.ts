import { describe, expect, it } from 'vitest';

import { enforceTorsoLayerCeiling, enforceTorsoLayerCompatibility } from '../trips-closet-only';
import { requiredSlotsForTier, requiredWeatherLayer, type OutfitSlot, type TierSlug } from '../../closet/closet-taxonomy';
import { validateTorsoLayerCount } from '../../ai-prompts/visualization-contract';

// Item 1c slot-requirement change: a cold trip day was code-forced to
// primaryTop + thermalLayer + outerwear, and a business day added the
// required secondaryTop (blazer) — four torso layers by construction.
// The ceiling is three torso pieces total.

function tripRequiredSlots(temperatureC: number | null, tier: TierSlug): OutfitSlot[] {
  // Mirrors the trip day builder's required-slots assembly
  // (domain/trips/trips-closet-only.ts): tier slots + the single required
  // weather layer, never both weather layers.
  const required: OutfitSlot[] = [...requiredSlotsForTier(tier)];
  const weatherLayer = requiredWeatherLayer(temperatureC, tier);
  if (weatherLayer) required.push(weatherLayer);
  return required;
}

function torsoCount(slots: OutfitSlot[]): number {
  return slots.filter((s) => ['primaryTop', 'secondaryTop', 'thermalLayer', 'outerwear'].includes(s)).length;
}

describe('trip required slots — at most one weather layer (Item 1c)', () => {
  it('cold-weather business trip (5°C): requiredSlots contains at most one of thermal/outerwear and total torso layers ≤ 3', () => {
    const required = tripRequiredSlots(5, 'business');
    expect(required).toContain('primaryTop');
    expect(required).toContain('secondaryTop');
    const weatherRequired = required.filter((s) => s === 'thermalLayer' || s === 'outerwear');
    expect(weatherRequired).toHaveLength(1);
    expect(weatherRequired[0]).toBe('outerwear');
    expect(torsoCount(required)).toBeLessThanOrEqual(3);
  });

  it('cold-weather casual trip (5°C): one weather layer, torso ≤ 3', () => {
    const required = tripRequiredSlots(5, 'casual');
    expect(required.filter((s) => s === 'thermalLayer' || s === 'outerwear')).toHaveLength(1);
    expect(torsoCount(required)).toBeLessThanOrEqual(3);
  });

  it('cool business trip (12°C): NO weather layer is required — the blazer alone carries the day', () => {
    const required = tripRequiredSlots(12, 'business');
    expect(required).toContain('secondaryTop');
    expect(required.filter((s) => s === 'thermalLayer' || s === 'outerwear')).toHaveLength(0);
    expect(torsoCount(required)).toBe(2);
  });

  it('unknown temperature: no weather layer is required for any tier', () => {
    for (const tier of ['casual', 'smart-casual', 'business'] as TierSlug[]) {
      const required = tripRequiredSlots(null, tier);
      expect(required.filter((s) => s === 'thermalLayer' || s === 'outerwear')).toHaveLength(0);
    }
  });

  it('every temperature/tier combination keeps torso layers ≤ 3', () => {
    for (const temp of [null, -5, 0, 5, 9, 10, 12, 17, 18, 20, 23, 24, 30] as (number | null)[]) {
      for (const tier of ['casual', 'smart-casual', 'business'] as TierSlug[]) {
        expect(torsoCount(tripRequiredSlots(temp, tier))).toBeLessThanOrEqual(3);
      }
    }
  });
});

describe('enforceTorsoLayerCeiling — the validator wired into the slot builder (Item 1c)', () => {
  const item = (id: string) => ({ id, title: id });

  it('drops the thermal layer when all four torso slots are filled (e.g. the model chose both offered weather layers over a blazer)', () => {
    const bySlot: Partial<Record<OutfitSlot, { id: string; title: string }>> = {
      primaryTop: item('shirt'),
      secondaryTop: item('blazer'),
      thermalLayer: item('sweater'),
      outerwear: item('overcoat'),
      bottoms: item('trousers'),
    };
    expect(validateTorsoLayerCount(bySlot)).not.toBeNull();
    enforceTorsoLayerCeiling(bySlot);
    expect(bySlot.thermalLayer).toBeUndefined();
    expect(validateTorsoLayerCount(bySlot)).toBeNull();
    // The structural layers survive: blazer and overcoat stay.
    expect(bySlot.secondaryTop).toBeDefined();
    expect(bySlot.outerwear).toBeDefined();
    expect(bySlot.primaryTop).toBeDefined();
  });

  it('is a no-op when the composition is already within the ceiling (three torso layers)', () => {
    const bySlot: Partial<Record<OutfitSlot, { id: string; title: string }>> = {
      primaryTop: item('shirt'),
      secondaryTop: item('blazer'),
      outerwear: item('overcoat'),
      bottoms: item('trousers'),
    };
    enforceTorsoLayerCeiling(bySlot);
    expect(bySlot.outerwear).toBeDefined();
    expect(validateTorsoLayerCount(bySlot)).toBeNull();
  });

  it('is a no-op when no thermal layer is present', () => {
    const bySlot: Partial<Record<OutfitSlot, { id: string; title: string }>> = {
      primaryTop: item('tee'),
      thermalLayer: item('sweater'),
      bottoms: item('jeans'),
    };
    enforceTorsoLayerCeiling(bySlot);
    expect(bySlot.thermalLayer).toBeDefined();
  });
});

// F7: a real, reported bug — a short-sleeve knit polo rendered over a
// long-sleeve turtleneck in a "Build from closet" outfit. Trip days share
// the same taxonomy/torso-slot framework (closet-taxonomy.ts), so the same
// deterministic backstop (outfit-compatibility.ts) runs here too.
describe('enforceTorsoLayerCompatibility — torso-layer garment compatibility (F7)', () => {
  const catItem = (id: string, title: string, category: string) => ({ id, title, category });

  it('drops the removable half of a competing-neckline conflict', () => {
    const polo = catItem('polo-1', 'Olive knit polo sweater', 'Polo');
    const turtleneck = catItem('tn-1', 'Navy merino turtleneck', 'Knitwear');
    const bySlot: Partial<Record<OutfitSlot, typeof polo>> = { primaryTop: polo, thermalLayer: turtleneck };
    enforceTorsoLayerCompatibility(bySlot, new Set(['primaryTop']));
    expect(bySlot.thermalLayer).toBeUndefined();
    expect(bySlot.primaryTop).toBeDefined();
  });

  it('never drops a pinned "definitely bring" anchor — leaves the conflict in place when there is no safe removal', () => {
    const polo = catItem('polo-1', 'Olive knit polo sweater', 'Polo');
    const turtleneck = catItem('tn-1', 'Navy merino turtleneck', 'Knitwear');
    const bySlot: Partial<Record<OutfitSlot, typeof polo>> = { primaryTop: polo, thermalLayer: turtleneck };
    // Both primaryTop (structurally required) and the turtleneck (pinned) are non-removable.
    enforceTorsoLayerCompatibility(bySlot, new Set(['primaryTop']), new Set([turtleneck.id]));
    expect(bySlot.primaryTop).toBeDefined();
    expect(bySlot.thermalLayer).toBeDefined();
  });

  it('is a no-op for a legitimate combination (turtleneck + blazer)', () => {
    const turtleneck = catItem('tn-1', 'Black turtleneck', 'Knitwear');
    const blazer = catItem('blazer-1', 'Navy blazer', 'Blazer');
    const bySlot: Partial<Record<OutfitSlot, typeof turtleneck>> = { primaryTop: turtleneck, secondaryTop: blazer };
    enforceTorsoLayerCompatibility(bySlot, new Set(['primaryTop']));
    expect(bySlot.primaryTop).toBeDefined();
    expect(bySlot.secondaryTop).toBeDefined();
  });
});
