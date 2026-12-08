import { describe, expect, it } from 'vitest';
import { resolveChoiceOutfits, ensureFootwearPresent, amendWhyItWorksForItemChange, type ChoiceOutfit } from '../closet-outfit-resolution';
import type { BuilderClosetItem, FrameworkBreakdown } from '../closet-outfit-builder';

// Characterizes resolveChoiceOutfits/ensureFootwearPresent after their
// Phase (local-first migration, closet outfit generation port) extraction
// from backend/src/modules/closet/closet-outfits.service.ts into a shared,
// generic domain/ module -- pins down the exact behavior (suit dual-role
// normalization, illegitimate-duplicate rejection, dedup, footwear
// guarantee) across the generalization so both the backend and the
// on-device app can trust the one shared implementation.

type TestItem = BuilderClosetItem;

function makeItem(id: string, title: string, category: string): TestItem {
  return { id, title, category, formality: 'casual' };
}
const mapItem = (item: TestItem) => item; // identity mapper -- tests don't need a separate DTO shape

const SUIT = makeItem('suit-1', 'Navy Suit', 'Suit');
const SHIRT = makeItem('shirt-1', 'White Shirt', 'Shirt');
const SHOES = makeItem('shoes-1', 'Black Oxfords', 'Shoes');
const TROUSERS = makeItem('trousers-1', 'Grey Trousers', 'Trousers');
const BLAZER = makeItem('blazer-1', 'Navy Blazer', 'Blazer');

type ResolveParams = Parameters<typeof resolveChoiceOutfits<TestItem, TestItem>>[0];

function baseParams(overrides: Partial<ResolveParams> = {}): ResolveParams {
  return {
    outfits: [] as ChoiceOutfit[],
    idsBySlot: {},
    validAccessoryIds: new Set<string>(),
    fixedItemIds: [],
    itemsById: new Map<string, TestItem>(),
    idPrefix: 'outfit',
    tier: 'business' as const,
    mapItem,
    ...overrides,
  };
}

describe('resolveChoiceOutfits', () => {
  it('resolves a simple outfit from chosenIds', () => {
    const itemsById = new Map([[SHIRT.id, SHIRT], [TROUSERS.id, TROUSERS], [SHOES.id, SHOES]]);
    const outfits: ChoiceOutfit[] = [
      { index: 0, title: 'Classic', whyItWorks: 'works', chosenIds: { primaryTop: SHIRT.id, bottoms: TROUSERS.id, footwear: SHOES.id }, accessoryIds: [] },
    ];
    const resolved = resolveChoiceOutfits(baseParams({
      outfits,
      idsBySlot: { primaryTop: [SHIRT.id], bottoms: [TROUSERS.id], footwear: [SHOES.id] },
      itemsById,
    }));
    expect(resolved).toHaveLength(1);
    expect(resolved[0]!.items.map((i) => i.id).sort()).toEqual([SHIRT.id, SHOES.id, TROUSERS.id].sort());
  });

  it('normalizes a suit dual-role: choosing a suit for bottoms forces the same suit onto secondaryTop', () => {
    const itemsById = new Map([[SUIT.id, SUIT], [SHOES.id, SHOES]]);
    const outfits: ChoiceOutfit[] = [
      { index: 0, title: 'Suited', whyItWorks: 'works', chosenIds: { bottoms: SUIT.id, secondaryTop: null, footwear: SHOES.id }, accessoryIds: [] },
    ];
    const resolved = resolveChoiceOutfits(baseParams({
      outfits,
      idsBySlot: { bottoms: [SUIT.id], footwear: [SHOES.id] },
      itemsById,
    }));
    expect(resolved).toHaveLength(1);
    // The suit id appears exactly once in the final item list (deduped), not twice.
    expect(resolved[0]!.items.filter((i) => i.id === SUIT.id)).toHaveLength(1);
  });

  it('rejects an outfit where two DIFFERENT non-suit slots land on the same id (a real model error)', () => {
    const itemsById = new Map([[SHIRT.id, SHIRT], [SHOES.id, SHOES]]);
    const outfits: ChoiceOutfit[] = [
      // primaryTop and bottoms both resolved to the same shirt id -- illegitimate, not a suit.
      { index: 0, title: 'Broken', whyItWorks: 'works', chosenIds: { primaryTop: SHIRT.id, bottoms: SHIRT.id, footwear: SHOES.id }, accessoryIds: [] },
    ];
    const resolved = resolveChoiceOutfits(baseParams({
      outfits,
      idsBySlot: { primaryTop: [SHIRT.id], bottoms: [SHIRT.id], footwear: [SHOES.id] },
      itemsById,
    }));
    expect(resolved).toHaveLength(0);
  });

  it('drops an outfit whose chosen id is not in that slot\'s own idsBySlot allowlist', () => {
    const itemsById = new Map([[SHIRT.id, SHIRT], [BLAZER.id, BLAZER]]);
    const outfits: ChoiceOutfit[] = [
      // BLAZER was never offered for primaryTop -- defensive rejection even though the schema enum should have prevented this.
      { index: 0, title: 'Invalid', whyItWorks: 'works', chosenIds: { primaryTop: BLAZER.id }, accessoryIds: [] },
    ];
    const resolved = resolveChoiceOutfits(baseParams({
      outfits,
      idsBySlot: { primaryTop: [SHIRT.id] },
      itemsById,
    }));
    expect(resolved).toHaveLength(0);
  });

  it('dedupes two outfits that resolve to the identical final item set', () => {
    const itemsById = new Map([[SHIRT.id, SHIRT], [TROUSERS.id, TROUSERS]]);
    const outfits: ChoiceOutfit[] = [
      { index: 0, title: 'A', whyItWorks: 'works', chosenIds: { primaryTop: SHIRT.id, bottoms: TROUSERS.id }, accessoryIds: [] },
      { index: 1, title: 'B (same items)', whyItWorks: 'works', chosenIds: { primaryTop: SHIRT.id, bottoms: TROUSERS.id }, accessoryIds: [] },
    ];
    const resolved = resolveChoiceOutfits(baseParams({
      outfits,
      idsBySlot: { primaryTop: [SHIRT.id], bottoms: [TROUSERS.id] },
      itemsById,
    }));
    expect(resolved).toHaveLength(1);
  });

  it('skips an outfit with no non-null chosen slots at all', () => {
    const itemsById = new Map([[SHIRT.id, SHIRT]]);
    const outfits: ChoiceOutfit[] = [
      { index: 0, title: 'Empty', whyItWorks: 'works', chosenIds: { secondaryTop: null }, accessoryIds: [] },
    ];
    const resolved = resolveChoiceOutfits(baseParams({ outfits, idsBySlot: { secondaryTop: [] }, itemsById }));
    expect(resolved).toHaveLength(0);
  });

  it('filters accessoryIds down to only valid ones and dedupes repeats', () => {
    const belt = makeItem('belt-1', 'Brown Belt', 'Belt');
    const itemsById = new Map([[SHIRT.id, SHIRT], [belt.id, belt]]);
    const outfits: ChoiceOutfit[] = [
      { index: 0, title: 'A', whyItWorks: 'works', chosenIds: { primaryTop: SHIRT.id }, accessoryIds: [belt.id, belt.id, 'not-a-real-id'] },
    ];
    const resolved = resolveChoiceOutfits(baseParams({
      outfits,
      idsBySlot: { primaryTop: [SHIRT.id] },
      validAccessoryIds: new Set([belt.id]),
      itemsById,
    }));
    expect(resolved[0]!.items.filter((i) => i.id === belt.id)).toHaveLength(1);
    expect(resolved[0]!.items.some((i) => i.id === 'not-a-real-id')).toBe(false);
  });
});

describe('ensureFootwearPresent', () => {
  const emptyFramework: FrameworkBreakdown = { frameworkLabel: 'Casual', slots: [{ label: 'Footwear', items: [] }] };

  it('leaves an outfit with footwear already present untouched', () => {
    const outfits = [{ items: [SHOES], framework: emptyFramework }];
    ensureFootwearPresent(outfits, [SHOES, SHIRT], 'casual', 0, mapItem);
    expect(outfits[0]!.items).toEqual([SHOES]);
  });

  it('appends a footwear item from the closet when none is present, and records it on the Footwear framework slot', () => {
    const outfits = [{ items: [SHIRT], framework: { frameworkLabel: 'Casual', slots: [{ label: 'Footwear', items: [] }] } }];
    ensureFootwearPresent(outfits, [SHIRT, SHOES], 'casual', 0, mapItem);
    expect(outfits[0]!.items.some((i) => i.id === SHOES.id)).toBe(true);
    expect(outfits[0]!.framework.slots.find((s) => s.label === 'Footwear')!.items).toEqual([{ title: SHOES.title, closetItemId: SHOES.id }]);
  });

  it('does nothing when the closet has no footwear item at all', () => {
    const outfits = [{ items: [SHIRT], framework: { frameworkLabel: 'Casual', slots: [{ label: 'Footwear', items: [] }] } }];
    ensureFootwearPresent(outfits, [SHIRT], 'casual', 0, mapItem);
    expect(outfits[0]!.items).toEqual([SHIRT]);
  });

  it('amends whyItWorks with a factual note when it appends footwear (03.6 #8)', () => {
    const outfits = [{
      items: [SHIRT],
      framework: { frameworkLabel: 'Casual', slots: [{ label: 'Footwear', items: [] }] },
      whyItWorks: 'The shirt carries the look.',
    }];
    ensureFootwearPresent(outfits, [SHIRT, SHOES], 'casual', 0, mapItem);
    expect(outfits[0]!.whyItWorks).toBe('The shirt carries the look. Finished with the Black Oxfords.');
  });

  it('leaves whyItWorks untouched when footwear was already present', () => {
    const outfits = [{ items: [SHOES], framework: emptyFramework, whyItWorks: 'The shoes ground it.' }];
    ensureFootwearPresent(outfits, [SHOES, SHIRT], 'casual', 0, mapItem);
    expect(outfits[0]!.whyItWorks).toBe('The shoes ground it.');
  });
});

describe('amendWhyItWorksForItemChange (03.6 #8)', () => {
  it('returns the text untouched when nothing changed', () => {
    expect(amendWhyItWorksForItemChange('It works.', {})).toBe('It works.');
  });

  it('appends a finish note for an added item', () => {
    expect(amendWhyItWorksForItemChange('It works.', { addedTitles: ['White leather sneakers'] })).toBe(
      'It works. Finished with the White leather sneakers.',
    );
  });

  it('appends an absence note for a removed item', () => {
    expect(amendWhyItWorksForItemChange('It works.', { removedTitles: ['Straw boater'] })).toBe(
      'It works. Worn without the Straw boater.',
    );
  });

  it('names both an addition and a removal, joined naturally', () => {
    expect(amendWhyItWorksForItemChange('It works.', {
      addedTitles: ['White leather sneakers', 'Black tote'],
      removedTitles: ['Straw boater'],
    })).toBe(
      'It works. Finished with the White leather sneakers and the Black tote. Worn without the Straw boater.',
    );
  });

  it('uses only the note when the original text is empty', () => {
    expect(amendWhyItWorksForItemChange('', { addedTitles: ['White leather sneakers'] })).toBe(
      'Finished with the White leather sneakers.',
    );
  });
});

// ── WP1 (Dec 2026, revised per ChatGPT challenge) ───────────────────────────
// One garment ID, one position. A garment may be ELIGIBLE for multiple roles
// (a sweater for both secondaryTop and thermalLayer on smart-casual) — the
// defect is assigning the SAME id to two simultaneous positions. The
// resolver normalizes an unambiguous duplicate (keep the earliest assignment,
// leave the unnecessary optional role empty) and rejects only when dropping
// it would leave a REQUIRED slot empty (no substitution — that would guess
// at the stylist's intent). diagnoseChoiceOutfits mirrors these decisions
// for the structured production diagnostics (no raw model output, no item
// ids in ordinary logs).

import { diagnoseChoiceOutfits, normalizeDuplicateSlotAssignments, SLOT_ASSIGNMENT_PRIORITY } from '../closet-outfit-resolution';

const SWEATER = makeItem('sweater-1', 'Navy Crewneck Sweater', 'Knitwear');
const WATCH = makeItem('watch-1', 'Steel Watch', 'Watch');
const SUNGLASSES = makeItem('sunglasses-1', 'Black Sunglasses', 'Sunglasses');

describe('WP1 duplicate normalization (one ID, one position)', () => {
  it('same sweater for secondaryTop + thermalLayer (smart-casual) normalizes: kept as secondaryTop, thermalLayer left empty', () => {
    const itemsById = new Map([
      [SHIRT.id, SHIRT], [TROUSERS.id, TROUSERS], [SHOES.id, SHOES],
      [SWEATER.id, SWEATER], [WATCH.id, WATCH], [SUNGLASSES.id, SUNGLASSES],
    ]);
    const outfits: ChoiceOutfit[] = [
      {
        index: 0, title: 'Layered', whyItWorks: 'works',
        chosenIds: {
          footwear: SHOES.id, bottoms: TROUSERS.id, primaryTop: SHIRT.id,
          secondaryTop: SWEATER.id, thermalLayer: SWEATER.id,
          watch: WATCH.id, sunglasses: SUNGLASSES.id,
        },
        accessoryIds: [],
      },
    ];
    const resolved = resolveChoiceOutfits(baseParams({
      outfits,
      idsBySlot: {
        footwear: [SHOES.id], bottoms: [TROUSERS.id], primaryTop: [SHIRT.id],
        secondaryTop: [SWEATER.id], thermalLayer: [SWEATER.id],
        watch: [WATCH.id], sunglasses: [SUNGLASSES.id],
      },
      itemsById,
      tier: 'smart-casual',
    }));
    expect(resolved).toHaveLength(1);
    // The sweater appears exactly once in the final item list.
    expect(resolved[0]!.items.filter((i) => i.id === SWEATER.id)).toHaveLength(1);
    // Framework shows it under Secondary Top; Thermal Layer is empty.
    const slots = new Map(resolved[0]!.framework.slots.map((s) => [s.label, s.items]));
    expect(slots.get('Secondary Top')).toEqual([{ title: SWEATER.title, closetItemId: SWEATER.id }]);
    expect(slots.get('Thermal Layer')).toEqual([]);
  });

  it('rejects when dropping the duplicate would leave a REQUIRED slot empty (no substitution)', () => {
    // Same shirt id for primaryTop (required) and bottoms (required) — the
    // canonical order keeps bottoms and drops primaryTop, which is required,
    // so the outfit is rejected rather than refilled with a guessed item.
    const itemsById = new Map([[SHIRT.id, SHIRT], [SHOES.id, SHOES]]);
    const outfits: ChoiceOutfit[] = [
      { index: 0, title: 'Broken', whyItWorks: 'works', chosenIds: { primaryTop: SHIRT.id, bottoms: SHIRT.id, footwear: SHOES.id }, accessoryIds: [] },
    ];
    const resolved = resolveChoiceOutfits(baseParams({
      outfits,
      idsBySlot: { primaryTop: [SHIRT.id], bottoms: [SHIRT.id], footwear: [SHOES.id] },
      itemsById,
    }));
    expect(resolved).toHaveLength(0);
  });

  it('a normalized outfit still counts toward delivery (3 of 5 valid → deliver 3)', () => {
    const itemsById = new Map([
      [SHIRT.id, SHIRT], [TROUSERS.id, TROUSERS], [SHOES.id, SHOES],
      [SWEATER.id, SWEATER], [WATCH.id, WATCH], [SUNGLASSES.id, SUNGLASSES],
    ]);
    const idsBySlot = {
      footwear: [SHOES.id], bottoms: [TROUSERS.id], primaryTop: [SHIRT.id],
      secondaryTop: [SWEATER.id], thermalLayer: [SWEATER.id],
      watch: [WATCH.id], sunglasses: [SUNGLASSES.id],
    };
    const good: ChoiceOutfit = {
      index: 0, title: 'Good', whyItWorks: 'works',
      chosenIds: { footwear: SHOES.id, bottoms: TROUSERS.id, primaryTop: SHIRT.id, watch: WATCH.id, sunglasses: SUNGLASSES.id },
      accessoryIds: [],
    };
    const duplicated: ChoiceOutfit = {
      index: 1, title: 'Duplicated', whyItWorks: 'works',
      chosenIds: { footwear: SHOES.id, bottoms: TROUSERS.id, primaryTop: SHIRT.id, secondaryTop: SWEATER.id, thermalLayer: SWEATER.id, watch: WATCH.id, sunglasses: SUNGLASSES.id },
      accessoryIds: [],
    };
    const unresolvable: ChoiceOutfit = {
      index: 2, title: 'Unresolvable', whyItWorks: 'works',
      chosenIds: { primaryTop: SHIRT.id, bottoms: SHIRT.id, footwear: SHOES.id },
      accessoryIds: [],
    };
    // Same item set as `good` (duplicate-set) — dropped even though valid.
    const duplicateSet: ChoiceOutfit = {
      index: 3, title: 'Same as good', whyItWorks: 'works',
      chosenIds: { footwear: SHOES.id, bottoms: TROUSERS.id, primaryTop: SHIRT.id, watch: WATCH.id, sunglasses: SUNGLASSES.id },
      accessoryIds: [],
    };
    const resolved = resolveChoiceOutfits(baseParams({
      outfits: [good, duplicated, unresolvable, duplicateSet],
      idsBySlot,
      itemsById,
      tier: 'smart-casual',
    }));
    // good + duplicated (normalized) deliver; unresolvable + duplicate-set drop.
    expect(resolved.map((o) => o.title).sort()).toEqual(['Duplicated', 'Good'].sort());
  });

  it('SLOT_ASSIGNMENT_PRIORITY keeps the framework-display order (secondaryTop before thermalLayer)', () => {
    expect(SLOT_ASSIGNMENT_PRIORITY.indexOf('secondaryTop')).toBeLessThan(SLOT_ASSIGNMENT_PRIORITY.indexOf('thermalLayer'));
    expect(SLOT_ASSIGNMENT_PRIORITY.indexOf('bottoms')).toBeLessThan(SLOT_ASSIGNMENT_PRIORITY.indexOf('primaryTop'));
  });
});

describe('WP1 diagnoseChoiceOutfits (structured diagnostics)', () => {
  it('reports a duplicated-slot model response as normalized with the dropped slot named', () => {
    const itemsById = new Map([
      [SHIRT.id, SHIRT], [TROUSERS.id, TROUSERS], [SHOES.id, SHOES],
      [SWEATER.id, SWEATER], [WATCH.id, WATCH], [SUNGLASSES.id, SUNGLASSES],
    ]);
    const outfits: ChoiceOutfit[] = [
      {
        index: 0, title: 'Layered', whyItWorks: 'works',
        chosenIds: {
          footwear: SHOES.id, bottoms: TROUSERS.id, primaryTop: SHIRT.id,
          secondaryTop: SWEATER.id, thermalLayer: SWEATER.id,
          watch: WATCH.id, sunglasses: SUNGLASSES.id,
        },
        accessoryIds: [],
      },
    ];
    const diagnosis = diagnoseChoiceOutfits({
      outfits,
      idsBySlot: {
        footwear: [SHOES.id], bottoms: [TROUSERS.id], primaryTop: [SHIRT.id],
        secondaryTop: [SWEATER.id], thermalLayer: [SWEATER.id],
        watch: [WATCH.id], sunglasses: [SUNGLASSES.id],
      },
      validAccessoryIds: new Set(),
      fixedItemIds: [],
      itemsById,
      tier: 'smart-casual',
    });
    expect(diagnosis).toEqual([{ index: 0, outcome: 'normalized', normalizedSlots: ['thermalLayer'] }]);
  });

  it('reports rejection codes for empty, invalid-id, duplicate-unresolvable, and duplicate-set', () => {
    const itemsById = new Map([[SHIRT.id, SHIRT], [TROUSERS.id, TROUSERS], [SHOES.id, SHOES]]);
    const outfits: ChoiceOutfit[] = [
      { index: 0, title: 'Empty', whyItWorks: 'works', chosenIds: { secondaryTop: null }, accessoryIds: [] },
      { index: 1, title: 'Invalid', whyItWorks: 'works', chosenIds: { primaryTop: BLAZER.id }, accessoryIds: [] },
      { index: 2, title: 'Unresolvable', whyItWorks: 'works', chosenIds: { primaryTop: SHIRT.id, bottoms: SHIRT.id, footwear: SHOES.id }, accessoryIds: [] },
      { index: 3, title: 'First', whyItWorks: 'works', chosenIds: { primaryTop: SHIRT.id, bottoms: TROUSERS.id, footwear: SHOES.id }, accessoryIds: [] },
      { index: 4, title: 'Same set', whyItWorks: 'works', chosenIds: { primaryTop: SHIRT.id, bottoms: TROUSERS.id, footwear: SHOES.id }, accessoryIds: [] },
    ];
    const diagnosis = diagnoseChoiceOutfits({
      outfits,
      // The shirt id is offered for BOTH primaryTop and bottoms here — that
      // is what makes the duplicate reachable at all (a real duplicated-slot
      // response can only pick ids the shortlist offered for that slot; the
      // zod builder now enforces this at parse time, and the resolver's
      // defensive check agrees).
      idsBySlot: { primaryTop: [SHIRT.id], bottoms: [TROUSERS.id, SHIRT.id], footwear: [SHOES.id], secondaryTop: [] },
      validAccessoryIds: new Set(),
      fixedItemIds: [],
      itemsById,
      tier: 'business',
    });
    expect(diagnosis).toEqual([
      { index: 0, outcome: 'rejected', rejectionCode: 'empty' },
      { index: 1, outcome: 'rejected', rejectionCode: 'invalid-id' },
      { index: 2, outcome: 'rejected', rejectionCode: 'duplicate-unresolvable' },
      { index: 3, outcome: 'accepted' },
      { index: 4, outcome: 'rejected', rejectionCode: 'duplicate-set' },
    ]);
  });

  it('agrees with resolveChoiceOutfits on accept/reject for the same inputs (sync guard)', () => {
    const itemsById = new Map([
      [SHIRT.id, SHIRT], [TROUSERS.id, TROUSERS], [SHOES.id, SHOES],
      [SWEATER.id, SWEATER], [BLAZER.id, BLAZER], [WATCH.id, WATCH], [SUNGLASSES.id, SUNGLASSES],
    ]);
    const idsBySlot = {
      footwear: [SHOES.id], bottoms: [TROUSERS.id], primaryTop: [SHIRT.id],
      secondaryTop: [SWEATER.id, BLAZER.id], thermalLayer: [SWEATER.id],
      watch: [WATCH.id], sunglasses: [SUNGLASSES.id],
    };
    const outfits: ChoiceOutfit[] = [
      { index: 0, title: 'Valid', whyItWorks: 'works', chosenIds: { footwear: SHOES.id, bottoms: TROUSERS.id, primaryTop: SHIRT.id }, accessoryIds: [] },
      { index: 1, title: 'Normalized', whyItWorks: 'works', chosenIds: { footwear: SHOES.id, bottoms: TROUSERS.id, primaryTop: SHIRT.id, secondaryTop: SWEATER.id, thermalLayer: SWEATER.id }, accessoryIds: [] },
      { index: 2, title: 'Invalid id', whyItWorks: 'works', chosenIds: { primaryTop: BLAZER.id }, accessoryIds: [] },
      { index: 3, title: 'Empty', whyItWorks: 'works', chosenIds: { secondaryTop: null }, accessoryIds: [] },
    ];
    const params = baseParams({ outfits, idsBySlot, itemsById, tier: 'smart-casual' });
    const resolved = resolveChoiceOutfits(params);
    const diagnosis = diagnoseChoiceOutfits({
      outfits, idsBySlot, validAccessoryIds: new Set(), fixedItemIds: [], itemsById, tier: 'smart-casual',
    });
    // Accepted + normalized diagnoses correspond exactly to resolved outfits.
    const deliverable = diagnosis.filter((d) => d.outcome !== 'rejected');
    expect(deliverable).toHaveLength(resolved.length);
    expect(deliverable.map((d) => outfits[d.index]!.title).sort()).toEqual(resolved.map((o) => o.title).sort());
  });
});

describe('WP1 normalizeDuplicateSlotAssignments (unit)', () => {
  it('drops only the later optional duplicate and reports the dropped slot', () => {
    const bySlot = new Map<string, string>([['secondaryTop', SWEATER.id], ['thermalLayer', SWEATER.id]]);
    const itemsById = new Map([[SWEATER.id, SWEATER]]);
    const result = normalizeDuplicateSlotAssignments({ bySlot, itemsById, tier: 'smart-casual' });
    expect(result).toEqual({ outcome: 'normalized', droppedSlots: ['thermalLayer'] });
    expect([...bySlot.entries()]).toEqual([['secondaryTop', SWEATER.id]]);
  });

  it('returns reject when a dropped duplicate is a required slot', () => {
    const bySlot = new Map<string, string>([['primaryTop', SHIRT.id], ['bottoms', SHIRT.id]]);
    const itemsById = new Map([[SHIRT.id, SHIRT]]);
    const result = normalizeDuplicateSlotAssignments({ bySlot, itemsById, tier: 'business' });
    expect(result).toEqual({ outcome: 'reject' });
  });

  it('ignores the legitimate suit dual-role', () => {
    const bySlot = new Map<string, string>([['bottoms', SUIT.id], ['secondaryTop', SUIT.id]]);
    const itemsById = new Map([[SUIT.id, SUIT]]);
    const result = normalizeDuplicateSlotAssignments({ bySlot, itemsById, tier: 'business' });
    expect(result).toEqual({ outcome: 'ok' });
  });
});
