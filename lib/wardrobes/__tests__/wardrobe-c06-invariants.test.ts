import { describe, expect, it, vi } from 'vitest';

// The analysis service imports openAiClient, whose api-key-store /
// model-config dependencies pull in React Native transitively —
// unparseable under vitest. Mock them the same way
// lib/closet-ai/__tests__/closet-analysis-service.test.ts does. No test
// here calls the real OpenAI path.
vi.mock('@/lib/ai/api-key-store', () => ({ getOpenAiApiKey: vi.fn(async () => 'sk-test') }));
vi.mock('@/lib/ai/model-config', () => ({
  resolveModelConfig: vi.fn(async () => ({
    textModel: 'gpt-4o-mini',
    outfitSketchModel: 'gpt-image-2.6-sunburst',
    outfitSketchQuality: 'high',
    garmentSketchModel: 'gpt-image-2.6-flare',
    garmentSketchQuality: 'medium',
    imageModelFallbacks: [],
  })),
}));

import { createTestDb, type TestDb } from '../../db/__tests__/test-db';
import { createClosetItem, getClosetItemById, getClosetItems } from '../../db/repositories/closet-items.repository';
import {
  createWardrobe,
  getWardrobe,
  renameWardrobe,
  deleteWardrobe,
  addWardrobeMembers,
  removeWardrobeMembers,
} from '../wardrobe-service';
import {
  upsertGeneratedOutfit,
  findGeneratedOutfit,
  type LocalOutfitResponse,
} from '../../db/repositories/outfits.repository';
import { analyseClosetLocally } from '../../closet-ai/closet-analysis-service';
import type { ClosetInterpretation } from '@/domain/closet/closet-analysis-schemas';
import type { ClosetAnalyseStylist } from '@/types/api';

// ── C06 validation ────────────────────────────────────────────────────────────
// The two cross-cutting invariants the feature rests on, pinned against a
// real migrated SQLite engine:
//   1. Historical integrity — a saved outfit's wardrobe provenance
//      (collectionId + anchor exception flag) survives membership removal,
//      rename, and deletion of the wardrobe. The label hides when the
//      wardrobe is gone (getName returns null); the stored outfit never
//      rewrites.
//   2. Wardrobe Intelligence invariance — creating, filling, and deleting
//      wardrobes changes nothing in the analysis counts/scores: the
//      analysis reads the whole closet (plain SELECT, no joins) and must
//      never be filtered by membership.
// The CRUD/membership invariants themselves (delete keeps garments, remove
// keeps the garment, one garment in several wardrobes, duplicate
// membership impossible) are pinned in
// lib/db/__tests__/collections.repository.test.ts and
// lib/wardrobes/__tests__/wardrobe-service.test.ts; bulk-selection
// behaviour (uncapped, survives category/sort changes, mutual exclusion
// with pairing, pair cap pinned at 2) is pinned in
// app/(app)/__tests__/use-closet-navigation-bulk.test.ts; constrained
// generation at all three choke points is pinned in the C04 service test
// files. This file pins only what those do not.

const ITEM_SPECS = [
  { title: 'White Oxford Shirt', category: 'Shirt' },
  { title: 'Blue Oxford Shirt', category: 'Shirt' },
  { title: 'Dark Indigo Jeans', category: 'Jeans' },
  { title: 'Black Chinos', category: 'Trousers' },
  { title: 'Navy Blazer', category: 'Blazer' },
  { title: 'Navy Crewneck Sweater', category: 'Knitwear' },
  { title: 'Grey Hoodie', category: 'Knitwear' },
  { title: 'Camel Overcoat', category: 'Coat' },
  { title: 'White T-Shirt', category: 'T-Shirt' },
  { title: 'Grey Wool Trousers', category: 'Trousers' },
  { title: 'Charcoal Suit Trousers', category: 'Trousers' },
  { title: 'Black Leather Shoes', category: 'Shoes' },
];

async function seedItems(db: TestDb): Promise<string[]> {
  const now = new Date();
  const ids: string[] = [];
  for (const [i, spec] of ITEM_SPECS.entries()) {
    const item = await createClosetItem(
      { id: `item-${i}`, title: spec.title, category: spec.category, savedAt: now, createdAt: now, updatedAt: now },
      db,
    );
    ids.push(item.id);
  }
  return ids;
}

type FreshResponseOverrides = Partial<Omit<LocalOutfitResponse, 'input'>> & {
  input?: Partial<LocalOutfitResponse['input']>;
};

function freshResponse(overrides: FreshResponseOverrides = {}): LocalOutfitResponse {
  return {
    requestId: overrides.requestId ?? `req-${Math.random().toString(36).slice(2)}`,
    status: 'completed',
    generatedAt: overrides.generatedAt ?? new Date().toISOString(),
    input: {
      anchorItemDescription: 'navy blazer',
      anchorImagePath: null,
      photoPending: false,
      selectedTiers: ['business'],
      ...overrides.input,
    },
    recommendations: overrides.recommendations ?? [
      {
        tier: 'business',
        title: 'Business look',
        anchorItem: 'navy blazer',
        keyPieces: [],
        shoes: [],
        accessories: [],
        fitNotes: [],
        whyItWorks: 'Works',
        stylingDirection: 'Direction',
        detailNotes: [],
        sketchStatus: 'pending',
        sketchImagePath: null,
        variantIndex: 0,
      },
    ],
  };
}

function stylist(name: string): ClosetAnalyseStylist {
  return {
    weak_note: `${name} weak note.`,
    excess_note: `${name} excess note.`,
    has_recommendations: true,
    no_gap_message: '',
    recommendations: Array.from({ length: 5 }, (_, i) => ({
      piece_name: `${name} piece ${i + 1}`,
      reason: `${name} reason ${i + 1}.`,
      versatility_tags: ['versatile'],
      impact_score: 80 - i,
    })),
  };
}

function mockInterpretation(): ClosetInterpretation {
  return { vittorio: stylist('Vittorio'), alessandra: stylist('Alessandra') };
}

describe('wardrobes — C06 invariants', () => {
  it('a saved outfit keeps its wardrobe provenance after membership removal, rename and delete', async () => {
    const db: TestDb = createTestDb();
    const ids = await seedItems(db);
    const wardrobe = await createWardrobe('Business wardrobe', null, db);
    await addWardrobeMembers(wardrobe.id, [ids[0]!, ids[1]!], db);

    const response = freshResponse({
      input: { closetOnly: true, collectionId: wardrobe.id, anchorOutsideCollection: true },
    });
    await upsertGeneratedOutfit(response, db);

    // Every membership-level change the feature allows, in sequence.
    await removeWardrobeMembers(wardrobe.id, [ids[0]!, ids[1]!], db);
    await renameWardrobe(wardrobe.id, 'Work wardrobe', null, db);
    await deleteWardrobe(wardrobe.id, db);

    const fetched = await findGeneratedOutfit(response.requestId, db);
    expect(fetched).not.toBeNull();
    // The stored provenance is untouched — the label hides because the
    // wardrobe is gone, not because history was rewritten.
    expect(fetched?.input.collectionId).toBe(wardrobe.id);
    expect(fetched?.input.anchorOutsideCollection).toBe(true);
    expect(fetched?.input.closetOnly).toBe(true);
    expect(fetched?.recommendations).toHaveLength(1);
    expect(fetched?.recommendations[0]?.title).toBe('Business look');
    // And the garments themselves survived all of it.
    expect((await getClosetItemById(ids[0]!, db))?.id).toBe(ids[0]);
    expect((await getClosetItemById(ids[1]!, db))?.id).toBe(ids[1]);
  });

  it('Wardrobe Intelligence counts and scores are unchanged by wardrobe membership', async () => {
    const db: TestDb = createTestDb();
    const ids = await seedItems(db);
    const runInterpretation = vi.fn(async () => mockInterpretation());

    const before = await analyseClosetLocally(db, { runInterpretation });
    expect(runInterpretation).not.toHaveBeenCalled();

    const wardrobe = await createWardrobe('Business wardrobe', null, db);
    await addWardrobeMembers(wardrobe.id, ids, db);
    // forceRefresh recomputes the scores instead of returning the cached
    // snapshot — this is the read that would move if membership leaked
    // into the analysis path.
    const during = await analyseClosetLocally(db, { runInterpretation, forceRefresh: true });
    expect(during.total_score).toBe(before.total_score);
    expect(during.sub_scores).toEqual(before.sub_scores);

    await deleteWardrobe(wardrobe.id, db);
    const after = await analyseClosetLocally(db, { runInterpretation, forceRefresh: true });
    expect(after.total_score).toBe(before.total_score);
    expect(after.sub_scores).toEqual(before.sub_scores);
  });

  it('F6: deleting a wardrobe deletes no garments — the garment count is identical before and after', async () => {
    const db: TestDb = createTestDb();
    const ids = await seedItems(db);
    const wardrobe = await createWardrobe('Business wardrobe', null, db);
    await addWardrobeMembers(wardrobe.id, ids, db);
    // A second wardrobe sharing one member: deleting the first must not
    // touch the second's membership either.
    const weekend = await createWardrobe('Weekend wardrobe', null, db);
    await addWardrobeMembers(weekend.id, [ids[0]!], db);

    const before = await getClosetItems(db);
    expect(before).toHaveLength(ids.length);
    await deleteWardrobe(wardrobe.id, db);
    const after = await getClosetItems(db);
    expect(after).toHaveLength(ids.length);
    expect(after.map((row) => row.id).sort()).toEqual(ids.slice().sort());
    // The surviving wardrobe keeps its member.
    expect((await getWardrobe(weekend.id, db))?.memberCount).toBe(1);
  });
});
