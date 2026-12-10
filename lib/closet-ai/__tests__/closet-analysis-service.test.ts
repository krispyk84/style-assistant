import { describe, expect, it, vi } from 'vitest';

// The service imports openAiClient, whose api-key-store / model-config
// dependencies pull in React Native transitively (expo-secure-store,
// AsyncStorage) — unparseable under vitest. Mock them the same way
// lib/ai/__tests__/openai-client.test.ts does. No test here calls the real
// OpenAI path (every forceRefresh passes runInterpretation), so these mocks
// only need to satisfy the import chain.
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
import { createClosetItem } from '../../db/repositories/closet-items.repository';
import { findLatestClosetAnalysisSnapshot } from '../../db/repositories/closet-analysis.repository';
import { analyseClosetLocally, CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE } from '../closet-analysis-service';
import type { ClosetInterpretation } from '@/domain/closet/closet-analysis-schemas';
import type { ClosetAnalyseStylist } from '@/types/api';

// WP1b (Dec 2026): the local analysis service against a real migrated
// SQLite engine. Pins the cost discipline (no paid call on merely opening),
// snapshot reuse, deterministic scoring, the three fingerprint behaviors,
// in-flight dedup, and the failure path (stale insights preserved).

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

type ItemSpec = { title: string; category: string; colorFamily?: string; formality?: string; season?: string; material?: string; subcategory?: string; uploadedImagePath?: string | null };

const BASE_ITEMS: ItemSpec[] = [
  { title: 'White Oxford Shirt', category: 'Shirt', subcategory: 'Dress Shirt', colorFamily: 'white', formality: 'Business', season: 'All Season', material: 'cotton' },
  { title: 'Blue Oxford Shirt', category: 'Shirt', subcategory: 'Dress Shirt', colorFamily: 'blue', formality: 'Business', season: 'All Season', material: 'cotton' },
  { title: 'Dark Indigo Jeans', category: 'Jeans', colorFamily: 'navy', formality: 'Casual', season: 'All Season', material: 'denim' },
  { title: 'Black Chinos', category: 'Trousers', colorFamily: 'black', formality: 'Smart Casual', season: 'All Season', material: 'cotton' },
  { title: 'Navy Blazer', category: 'Blazer', colorFamily: 'navy', formality: 'Business', season: 'Fall', material: 'wool' },
  { title: 'Navy Crewneck Sweater', category: 'Knitwear', colorFamily: 'navy', formality: 'Smart Casual', season: 'Fall', material: 'wool' },
  { title: 'Grey Hoodie', category: 'Knitwear', colorFamily: 'grey', formality: 'Casual', season: 'Winter', material: 'cotton' },
  { title: 'Camel Overcoat', category: 'Coat', colorFamily: 'camel', formality: 'Business', season: 'Winter', material: 'wool' },
  { title: 'White T-Shirt', category: 'T-Shirt', colorFamily: 'white', formality: 'Casual', season: 'Summer', material: 'cotton' },
  { title: 'Grey Wool Trousers', category: 'Trousers', colorFamily: 'grey', formality: 'Business', season: 'All Season', material: 'wool' },
  { title: 'Charcoal Suit Trousers', category: 'Trousers', colorFamily: 'charcoal', formality: 'Business', season: 'All Season', material: 'wool' },
  { title: 'Black Leather Shoes', category: 'Shoes', colorFamily: 'black', formality: 'Business', season: 'All Season', material: 'leather' },
  { title: 'White Sneakers', category: 'Sneakers', colorFamily: 'white', formality: 'Casual', season: 'All Season', material: 'leather' },
  { title: 'Brown Leather Belt', category: 'Belt', colorFamily: 'brown', formality: 'Business', season: 'All Season', material: 'leather' },
];

async function seedDb(db: TestDb, items: ItemSpec[] = BASE_ITEMS) {
  const now = new Date();
  for (const [i, spec] of items.entries()) {
    await createClosetItem(
      {
        id: `item-${i}`,
        title: spec.title,
        category: spec.category,
        subcategory: spec.subcategory ?? null,
        colorFamily: spec.colorFamily ?? null,
        formality: spec.formality ?? null,
        season: spec.season ?? null,
        material: spec.material ?? null,
        uploadedImagePath: spec.uploadedImagePath ?? null,
        savedAt: now,
        createdAt: now,
        updatedAt: now,
      },
      db,
    );
  }
}

describe('analyseClosetLocally (WP1b)', () => {
  it('throws the insufficient-items error below the ≥10 eligible gate', async () => {
    const db = createTestDb();
    await seedDb(db, BASE_ITEMS.slice(0, 5));
    await expect(analyseClosetLocally(db, {})).rejects.toThrow(CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE);
  });

  it('returns a real deterministic report on first open with NO paid AI call and null interpretation', async () => {
    const db = createTestDb();
    await seedDb(db);
    const runInterpretation = vi.fn(async () => mockInterpretation());
    const result = await analyseClosetLocally(db, { runInterpretation });
    expect(runInterpretation).not.toHaveBeenCalled();
    expect(result.total_score).toBeGreaterThan(0);
    expect(result.total_score).toBeLessThanOrEqual(100);
    expect(result.summary.length).toBeGreaterThan(0);
    for (const value of Object.values(result.sub_scores)) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(10);
    }
    expect(result.delta.direction).toBe('first');
    expect(result.vittorio).toBeNull();
    expect(result.alessandra).toBeNull();
    expect(result.closet_hash).toMatch(/^[0-9a-f]{24}$/);
    // The deterministic parts are persisted (snapshot with null advice).
    const snapshot = await findLatestClosetAnalysisSnapshot(db);
    expect(snapshot).not.toBeNull();
    expect(snapshot!.totalScore).toBe(result.total_score);
    expect(snapshot!.stylistAdvice).toBeNull();
    expect(snapshot!.methodologyVersion).toBe('deterministic-1.0.0');
  });

  it('refresh without wardrobe changes reproduces the identical numerical score', async () => {
    const db = createTestDb();
    await seedDb(db);
    const runInterpretation = vi.fn(async () => mockInterpretation());
    const first = await analyseClosetLocally(db, { runInterpretation });
    const refreshed = await analyseClosetLocally(db, { forceRefresh: true, runInterpretation });
    expect(runInterpretation).toHaveBeenCalledTimes(1);
    expect(refreshed.total_score).toBe(first.total_score);
    expect(refreshed.sub_scores).toEqual(first.sub_scores);
    expect(refreshed.vittorio).not.toBeNull();
    expect(refreshed.alessandra).not.toBeNull();
    expect(refreshed.interpretationStale).toBe(false);
    // A second open reuses the snapshot: zero further AI calls.
    const reopened = await analyseClosetLocally(db, { runInterpretation });
    expect(runInterpretation).toHaveBeenCalledTimes(1);
    expect(reopened.total_score).toBe(first.total_score);
    expect(reopened.vittorio?.weak_note).toBe('Vittorio weak note.');
    expect(reopened.delta.direction).toBe('same');
  });

  it('adding a relevant garment recalculates the score per the methodology', async () => {
    const db = createTestDb();
    // Wardrobe with NO shirt-category item at all (a tier-1 essential is
    // entirely unmatched), kept at the ≥10 eligible gate by a polo.
    const withoutShirts = BASE_ITEMS.filter((i) => i.category !== 'Shirt').concat([
      { title: 'Black Polo Shirt', category: 'Polo', colorFamily: 'black', formality: 'Smart Casual', season: 'All Season', material: 'cotton' },
    ]);
    await seedDb(db, withoutShirts);
    const runInterpretation = vi.fn(async () => mockInterpretation());
    const before = await analyseClosetLocally(db, { runInterpretation });
    const now = new Date();
    await createClosetItem(
      { id: 'item-shirt', title: 'White Oxford Shirt', category: 'Shirt', subcategory: 'Dress Shirt', colorFamily: 'white', formality: 'Business', season: 'All Season', material: 'cotton', savedAt: now, createdAt: now, updatedAt: now },
      db,
    );
    const after = await analyseClosetLocally(db, { runInterpretation });
    expect(runInterpretation).not.toHaveBeenCalled();
    // Filling an entirely unmatched tier-1 essential moves the deterministic score up.
    expect(after.total_score).toBeGreaterThan(before.total_score);
    expect(after.delta.direction).toBe('up');
    expect(after.closet_hash).not.toBe(before.closet_hash);
  });

  it('changing a garment photograph does not move the metadata-based score', async () => {
    const db = createTestDb();
    await seedDb(db);
    const runInterpretation = vi.fn(async () => mockInterpretation());
    const before = await analyseClosetLocally(db, { runInterpretation });
    // Change only the photo path of one item (via a fresh insert + delete is
    // overkill — update the row directly through the repository's update).
    const { updateClosetItem } = await import('../../db/repositories/closet-items.repository');
    await updateClosetItem('item-0', { uploadedImagePath: '/new-photo.jpg', sketchImagePath: '/new-sketch.png' }, db);
    const after = await analyseClosetLocally(db, { runInterpretation });
    expect(after.total_score).toBe(before.total_score);
    expect(after.sub_scores).toEqual(before.sub_scores);
    expect(after.closet_hash).toBe(before.closet_hash);
    expect(after.delta.direction).toBe('same');
  });

  it('changing preferences stales the AI insights independently of the score', async () => {
    const db = createTestDb();
    await seedDb(db);
    const runInterpretation = vi.fn(async () => mockInterpretation());
    const prefs = { trendiness: 50, lastStylingFormality: ['smart-casual'] as const, lastStylingClosetOnly: false };
    const refreshed = await analyseClosetLocally(db, { forceRefresh: true, preferences: prefs, runInterpretation });
    expect(refreshed.interpretationStale).toBe(false);
    const changedPrefs = await analyseClosetLocally(db, {
      preferences: { trendiness: 90, lastStylingFormality: ['smart-casual'], lastStylingClosetOnly: false },
      runInterpretation,
    });
    expect(runInterpretation).toHaveBeenCalledTimes(1);
    expect(changedPrefs.total_score).toBe(refreshed.total_score);
    expect(changedPrefs.interpretationStale).toBe(true);
    // The stale cached insights are still shown, not dropped.
    expect(changedPrefs.vittorio?.weak_note).toBe('Vittorio weak note.');
    expect(changedPrefs.interpretationUpdatedAt).toBe(refreshed.interpretationUpdatedAt);
  });

  it('two concurrent refreshes share one paid AI call (duplicate requests prevented)', async () => {
    const db = createTestDb();
    await seedDb(db);
    const runInterpretation = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return mockInterpretation();
    });
    const [a, b] = await Promise.all([
      analyseClosetLocally(db, { forceRefresh: true, runInterpretation }),
      analyseClosetLocally(db, { forceRefresh: true, runInterpretation }),
    ]);
    expect(runInterpretation).toHaveBeenCalledTimes(1);
    expect(a.vittorio?.weak_note).toBe(b.vittorio?.weak_note);
    expect(a.total_score).toBe(b.total_score);
  });

  it('a wardrobe change during analysis leaves the result tagged with its original input fingerprint', async () => {
    const db = createTestDb();
    await seedDb(db);
    const first = await analyseClosetLocally(db, { runInterpretation: vi.fn(async () => mockInterpretation()) });
    // The mock mutates the wardrobe while the AI call is "in flight".
    const mutatingMock = vi.fn(async () => {
      const now = new Date();
      await createClosetItem(
        { id: 'item-late', title: 'Grey Wool Scarf', category: 'Scarf', colorFamily: 'grey', formality: 'Smart Casual', season: 'Winter', material: 'wool', savedAt: now, createdAt: now, updatedAt: now },
        db,
      );
      return mockInterpretation();
    });
    const result = await analyseClosetLocally(db, { forceRefresh: true, runInterpretation: mutatingMock });
    expect(mutatingMock).toHaveBeenCalledTimes(1);
    // The result is associated with the fingerprint captured at call start.
    expect(result.closet_hash).toBe(first.closet_hash);
    const snapshot = await findLatestClosetAnalysisSnapshot(db);
    expect(snapshot!.closetHash).toBe(first.closet_hash);
  });

  it('a failed AI refresh preserves the previous insights (stale result, no throw)', async () => {
    const db = createTestDb();
    await seedDb(db);
    const ok = vi.fn(async () => mockInterpretation());
    const refreshed = await analyseClosetLocally(db, { forceRefresh: true, runInterpretation: ok });
    expect(refreshed.vittorio).not.toBeNull();
    const failing = vi.fn(async (): Promise<ClosetInterpretation> => {
      throw new Error('OPENAI_UNAVAILABLE');
    });
    const result = await analyseClosetLocally(db, { forceRefresh: true, runInterpretation: failing });
    expect(failing).toHaveBeenCalledTimes(1);
    // Deterministic parts are fresh; the cached insights survive.
    expect(result.total_score).toBe(refreshed.total_score);
    expect(result.vittorio?.weak_note).toBe('Vittorio weak note.');
    expect(result.alessandra?.weak_note).toBe('Alessandra weak note.');
    // Nothing changed, so the cached interpretation is still fresh, not stale.
    expect(result.interpretationStale).toBe(false);
  });

  it('a failed first refresh (no cached insights) still returns the deterministic report', async () => {
    const db = createTestDb();
    await seedDb(db);
    const failing = vi.fn(async (): Promise<ClosetInterpretation> => {
      throw new Error('OPENAI_UNAVAILABLE');
    });
    const result = await analyseClosetLocally(db, { forceRefresh: true, runInterpretation: failing });
    expect(result.total_score).toBeGreaterThan(0);
    expect(result.vittorio).toBeNull();
    expect(result.alessandra).toBeNull();
    expect(result.interpretationStale).toBe(false);
  });
});

describe('analyseClosetLocally response context (WP4)', () => {
  it('carries the deterministic composition on first open', async () => {
    const db = createTestDb();
    await seedDb(db);
    const result = await analyseClosetLocally(db, { runInterpretation: vi.fn(async () => mockInterpretation()) });
    expect(result.composition).toBeDefined();
    expect(result.composition!.itemCount).toBe(BASE_ITEMS.length);
    expect(result.composition!.eligibleItemCount).toBeGreaterThanOrEqual(10);
    expect(result.composition!.categoryCounts['Shirt']).toBe(2);
    expect(result.composition!.colorFamilyCounts['navy']).toBeGreaterThan(0);
    expect(result.composition!.seasonCounts.spring).toBeGreaterThan(0);
    expect(result.composition!.formalityCounts.business).toBeGreaterThan(0);
    expect(result.composition!.layering.totalItems).toBeGreaterThan(0);
    // Nothing anchored or matched in the seed — every item is least-used,
    // oldest saved first (all share one savedAt, so the title breaks ties).
    expect(result.composition!.leastUsed).toHaveLength(3);
    expect(result.composition!.mostAnchored).toEqual([]);
  });

  it('carries the previous sub-scores and methodology versions after an inventory change', async () => {
    const db = createTestDb();
    await seedDb(db);
    const runInterpretation = vi.fn(async () => mockInterpretation());
    const before = await analyseClosetLocally(db, { runInterpretation });
    expect(before.previous_sub_scores).toBeNull();
    expect(before.previous_methodology_version).toBeNull();
    expect(before.methodology_version).toBe('deterministic-1.0.0');

    const now = new Date();
    await createClosetItem(
      { id: 'item-jacket', title: 'Olive Field Jacket', category: 'Jacket', colorFamily: 'olive', formality: 'Casual', season: 'Fall', material: 'cotton', savedAt: now, createdAt: now, updatedAt: now },
      db,
    );
    const after = await analyseClosetLocally(db, { runInterpretation });
    expect(after.previous_sub_scores).toEqual(before.sub_scores);
    expect(after.previous_methodology_version).toBe('deterministic-1.0.0');
    expect(after.methodology_version).toBe('deterministic-1.0.0');
    expect(after.composition!.itemCount).toBe(BASE_ITEMS.length + 1);
  });
});
