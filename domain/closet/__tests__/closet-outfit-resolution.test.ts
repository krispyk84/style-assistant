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
