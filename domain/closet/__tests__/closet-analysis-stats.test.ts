import { describe, expect, it } from 'vitest';
import { configSchema, type ScoringConfig } from '../../wardrobe-score/scoring-config.schemas';
import {
  computeClosetStats,
  computeAnalysisBreakdown,
  deriveDeficientCategory,
  deriveExcessCategory,
  buildInterpretationIndex,
  buildClosetComposition,
  type ClosetAnalysisItem,
} from '../closet-analysis-stats';

// WP1b (Dec 2026): one shared local statistics projection — the score, the
// five breakdown dimensions, the deficient/excess callouts, and the AI
// interpretation's read-only context all derive from this single
// computation. Tests pin determinism (same items, any order → same numbers),
// the breakdown formulas, and the deficient/excess rules.

const TEST_CONFIG: ScoringConfig = configSchema.parse({
  scoringVersion: '1.0.0',
  dimensionWeights: { essentialsCoverage: 0.4, versatilityFunctionality: 0.35, trendRelevance: 0.25 },
  essentialsTierWeights: { tier1: 0.55, tier2: 0.3, tier3: 0.15 },
  scoreBands: [
    { min: 90, max: 100, label: 'Exceptional', description: '' },
    { min: 75, max: 89, label: 'Strong', description: '' },
    { min: 60, max: 74, label: 'Solid', description: '' },
    { min: 45, max: 59, label: 'Developing', description: '' },
    { min: 0, max: 44, label: 'Needs Work', description: '' },
  ],
  versatilityWeights: { occasionSpread: 0.25, colorDistribution: 0.25, categoryGaps: 0.25, mixAndMatchPotential: 0.25 },
  essentialsMasterList: {
    tier1: [
      { id: 'white-dress-shirt', label: 'White dress shirt', categories: ['Shirt'], subcategories: ['Dress Shirt'], colorFamilies: ['white'], keywords: ['white', 'dress shirt'] },
      { id: 'dark-wash-jeans', label: 'Dark wash jeans', categories: ['Jeans'], subcategories: [], colorFamilies: ['navy'], keywords: ['jeans'] },
    ],
    tier2: [
      { id: 'navy-blazer', label: 'Navy blazer', categories: ['Blazer'], subcategories: [], colorFamilies: ['navy'], keywords: ['blazer'] },
    ],
    tier3: [
      { id: 'wool-scarf', label: 'Wool scarf', categories: ['Scarf'], subcategories: [], colorFamilies: [], keywords: ['scarf'] },
    ],
  },
});

function item(partial: Partial<ClosetAnalysisItem> & { title: string; category: string }): ClosetAnalysisItem {
  return { subcategory: null, brand: null, primaryColor: null, colorFamily: null, material: null, formality: null, silhouette: null, season: null, pattern: null, weight: null, fitStatus: null, timesAnchored: 0, matchCount: 0, ...partial };
}

// A balanced 12-item wardrobe: shirts, jeans, blazer, sweater, coat, shoes.
const BALANCED: ClosetAnalysisItem[] = [
  item({ title: 'White Oxford Shirt', category: 'Shirt', subcategory: 'Dress Shirt', colorFamily: 'white', formality: 'Business', season: 'All Season', material: 'cotton' }),
  item({ title: 'Blue Oxford Shirt', category: 'Shirt', subcategory: 'Dress Shirt', colorFamily: 'blue', formality: 'Business', season: 'All Season', material: 'cotton' }),
  item({ title: 'Dark Indigo Jeans', category: 'Jeans', colorFamily: 'navy', formality: 'Casual', season: 'All Season', material: 'denim', silhouette: 'slim' }),
  item({ title: 'Black Chinos', category: 'Trousers', colorFamily: 'black', formality: 'Smart Casual', season: 'All Season', material: 'cotton' }),
  item({ title: 'Navy Blazer', category: 'Blazer', colorFamily: 'navy', formality: 'Business', season: 'Fall', material: 'wool' }),
  item({ title: 'Navy Crewneck Sweater', category: 'Knitwear', colorFamily: 'navy', formality: 'Smart Casual', season: 'Fall', material: 'wool' }),
  item({ title: 'Grey Hoodie', category: 'Knitwear', colorFamily: 'grey', formality: 'Casual', season: 'Winter', material: 'cotton' }),
  item({ title: 'Camel Overcoat', category: 'Coat', colorFamily: 'camel', formality: 'Business', season: 'Winter', material: 'wool' }),
  item({ title: 'White T-Shirt', category: 'T-Shirt', colorFamily: 'white', formality: 'Casual', season: 'Summer', material: 'cotton' }),
  item({ title: 'Black Leather Shoes', category: 'Shoes', colorFamily: 'black', formality: 'Business', season: 'All Season', material: 'leather' }),
  item({ title: 'White Sneakers', category: 'Sneakers', colorFamily: 'white', formality: 'Casual', season: 'All Season', material: 'leather' }),
  item({ title: 'Brown Leather Belt', category: 'Belt', colorFamily: 'brown', formality: 'Business', season: 'All Season', material: 'leather' }),
];

describe('computeClosetStats (WP1b)', () => {
  it('is deterministic: same items in any order give identical stats', () => {
    const a = computeClosetStats(BALANCED, TEST_CONFIG);
    const b = computeClosetStats([...BALANCED].reverse(), TEST_CONFIG);
    expect(b).toEqual(a);
  });

  it('counts eligible items excluding accessories and shoes (the ≥10 gate)', () => {
    const stats = computeClosetStats(BALANCED, TEST_CONFIG);
    expect(stats.itemCount).toBe(12);
    // Shoes, Sneakers, Belt are excluded; the other 9 count.
    expect(stats.eligibleItemCount).toBe(9);
  });

  it('counts seasons with All Season covering all four', () => {
    const stats = computeClosetStats(BALANCED, TEST_CONFIG);
    expect(stats.seasonCounts.spring).toBeGreaterThan(0);
    expect(stats.seasonCounts.summer).toBeGreaterThan(0);
    expect(stats.seasonCounts.autumn).toBeGreaterThan(0);
    expect(stats.seasonCounts.winter).toBeGreaterThan(0);
    // 7 All Season items + Fall/Winter/Summer specifics.
    expect(stats.seasonCounts.spring).toBe(7);
  });

  it('counts layering pieces by slot (blazer → secondaryTop, sweater/hoodie → thermalLayer, coat → outerwear)', () => {
    const stats = computeClosetStats(BALANCED, TEST_CONFIG);
    expect(stats.layering.secondaryTop).toBeGreaterThanOrEqual(1);
    expect(stats.layering.thermalLayer).toBeGreaterThanOrEqual(2);
    expect(stats.layering.outerwear).toBeGreaterThanOrEqual(1);
    expect(stats.layering.totalItems).toBeGreaterThanOrEqual(4);
  });

  it('tracks wear history (most-anchored pieces)', () => {
    const worn = BALANCED.map((i) => (i.title === 'White Oxford Shirt' ? { ...i, timesAnchored: 5, matchCount: 3 } : i));
    const stats = computeClosetStats(worn, TEST_CONFIG);
    expect(stats.totalAnchored).toBe(5);
    expect(stats.totalMatched).toBe(3);
    expect(stats.mostAnchored[0]).toEqual({ title: 'White Oxford Shirt', category: 'Shirt', timesAnchored: 5 });
  });
});

describe('computeAnalysisBreakdown (WP1b)', () => {
  it('returns five 0–10 integers', () => {
    const breakdown = computeAnalysisBreakdown(computeClosetStats(BALANCED, TEST_CONFIG));
    for (const value of Object.values(breakdown)) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(10);
    }
  });

  it('is deterministic for the same stats', () => {
    const stats = computeClosetStats(BALANCED, TEST_CONFIG);
    expect(computeAnalysisBreakdown(stats)).toEqual(computeAnalysisBreakdown(computeClosetStats([...BALANCED].reverse(), TEST_CONFIG)));
  });

  it('scores seasonal coverage 10 when all four seasons are covered and 0 when none are', () => {
    const allSeason = computeAnalysisBreakdown(computeClosetStats(
      [item({ title: 'All-Season Shirt', category: 'Shirt', season: 'All Season' })], TEST_CONFIG,
    ));
    expect(allSeason.seasonal_coverage).toBe(10);
    const noSeason = computeAnalysisBreakdown(computeClosetStats(
      [item({ title: 'Mystery Shirt', category: 'Shirt' })], TEST_CONFIG,
    ));
    expect(noSeason.seasonal_coverage).toBe(0);
  });

  it('scores layering 0 when there is nothing to layer with', () => {
    const breakdown = computeAnalysisBreakdown(computeClosetStats(
      [item({ title: 'White T-Shirt', category: 'T-Shirt', season: 'Summer' })], TEST_CONFIG,
    ));
    expect(breakdown.layering_options).toBe(0);
  });

  it('rewards a balanced wardrobe with a high formality range', () => {
    const breakdown = computeAnalysisBreakdown(computeClosetStats(BALANCED, TEST_CONFIG));
    // Bands: casual 4 items → 2, smart-casual 2 → 1, business 6 → 2.5,
    // formal 0 → 0; 5.5 rounds to 6. No formal pieces is what caps it.
    expect(breakdown.formality_range).toBe(6);
    expect(breakdown.occasion_coverage).toBeGreaterThan(0);
  });
});

describe('deriveDeficientCategory / deriveExcessCategory (WP1b)', () => {
  it('names the first missing tier-1 essential as deficient', () => {
    // No white dress shirt and no dark jeans in this closet.
    const stats = computeClosetStats(
      [item({ title: 'Navy Blazer', category: 'Blazer', colorFamily: 'navy' })],
      TEST_CONFIG,
    );
    expect(stats.essentials.missingTier1).toContain('White dress shirt');
    expect(deriveDeficientCategory(stats)).toBe('White dress shirt');
  });

  it('falls through tiers: tier-1 and tier-2 complete but tier-3 missing names the tier-3 essential', () => {
    const stats = computeClosetStats(BALANCED, TEST_CONFIG);
    expect(stats.essentials.missingTier1).toEqual([]);
    expect(stats.essentials.missingTier2).toEqual([]);
    // No scarf in the balanced closet — the tier-3 'Wool scarf' is the
    // most important missing essential that remains.
    expect(deriveDeficientCategory(stats)).toBe('Wool scarf');
  });

  it('returns empty deficient when every essential is present', () => {
    const complete = [...BALANCED, item({ title: 'Grey Wool Scarf', category: 'Scarf', colorFamily: 'grey', formality: 'Smart Casual', season: 'Winter', material: 'wool' })];
    const stats = computeClosetStats(complete, TEST_CONFIG);
    expect(stats.essentials.missingTier1).toEqual([]);
    expect(stats.essentials.missingTier2).toEqual([]);
    expect(stats.essentials.missingTier3).toEqual([]);
    expect(deriveDeficientCategory(stats)).toBe('');
  });

  it('names the excess category only when one category holds a quarter or more of the wardrobe', () => {
    const dominated = Array.from({ length: 8 }, (_, i) => item({ title: `Tee ${i}`, category: 'T-Shirt', colorFamily: 'white' }))
      .concat([item({ title: 'Jeans', category: 'Jeans' }), item({ title: 'Shirt', category: 'Shirt' })]);
    expect(deriveExcessCategory(computeClosetStats(dominated, TEST_CONFIG))).toBe('T-Shirt');
    expect(deriveExcessCategory(computeClosetStats(BALANCED, TEST_CONFIG))).toBe('');
  });
});

describe('leastUsed + buildClosetComposition (WP4)', () => {
  it('names never-anchored, never-matched pieces, oldest saved first, capped at 3', () => {
    const items = [
      item({ title: 'New Tee', category: 'T-Shirt', savedAt: '2026-12-01T00:00:00.000Z' }),
      item({ title: 'Old Coat', category: 'Coat', savedAt: '2026-01-15T00:00:00.000Z' }),
      item({ title: 'Mid Blazer', category: 'Blazer', savedAt: '2026-06-01T00:00:00.000Z' }),
      item({ title: 'Anchored Shirt', category: 'Shirt', timesAnchored: 2, savedAt: '2025-01-01T00:00:00.000Z' }),
      item({ title: 'Matched Jeans', category: 'Jeans', matchCount: 1, savedAt: '2025-01-01T00:00:00.000Z' }),
      item({ title: 'Fourth Tee', category: 'T-Shirt', savedAt: '2026-11-01T00:00:00.000Z' }),
    ];
    const stats = computeClosetStats(items, TEST_CONFIG);
    expect(stats.leastUsed).toEqual([
      { title: 'Old Coat', category: 'Coat', savedAt: '2026-01-15T00:00:00.000Z' },
      { title: 'Mid Blazer', category: 'Blazer', savedAt: '2026-06-01T00:00:00.000Z' },
      { title: 'Fourth Tee', category: 'T-Shirt', savedAt: '2026-11-01T00:00:00.000Z' },
    ]);
  });

  it('sorts items without a saved date last, and stays deterministic under input reversal', () => {
    const items = [
      item({ title: 'Dated Tee', category: 'T-Shirt', savedAt: '2026-03-01T00:00:00.000Z' }),
      item({ title: 'Undated Tee', category: 'T-Shirt' }),
    ];
    const stats = computeClosetStats(items, TEST_CONFIG);
    expect(stats.leastUsed.map((i) => i.title)).toEqual(['Dated Tee', 'Undated Tee']);
    expect(stats.leastUsed[1]).toEqual({ title: 'Undated Tee', category: 'T-Shirt', savedAt: null });
    const reversed = computeClosetStats([...items].reverse(), TEST_CONFIG);
    expect(reversed.leastUsed).toEqual(stats.leastUsed);
  });

  it('buildClosetComposition picks the composition fields and nothing else', () => {
    const stats = computeClosetStats(BALANCED, TEST_CONFIG);
    const composition = buildClosetComposition(stats);
    expect(composition.itemCount).toBe(12);
    expect(composition.eligibleItemCount).toBe(9);
    expect(composition.categoryCounts).toEqual(stats.categoryCounts);
    expect(composition.colorFamilyCounts).toEqual(stats.colorFamilyCounts);
    expect(composition.seasonCounts).toEqual(stats.seasonCounts);
    expect(composition.formalityCounts).toEqual(stats.formalityCounts);
    expect(composition.layering).toEqual(stats.layering);
    expect(composition.mostAnchored).toEqual(stats.mostAnchored);
    expect(composition.leastUsed).toEqual(stats.leastUsed);
    expect(composition).not.toHaveProperty('essentials');
    expect(composition).not.toHaveProperty('versatility');
  });
});

describe('buildInterpretationIndex (WP1b)', () => {
  it('carries names and attributes but no ids, photo paths, or whole records', () => {
    const index = buildInterpretationIndex(BALANCED);
    expect(index).toHaveLength(12);
    expect(index[0]).toEqual({
      name: 'White Oxford Shirt',
      category: 'Shirt',
      subcategory: 'Dress Shirt',
      color_family: 'white',
      formality: 'Business',
      silhouette: null,
      season: 'All Season',
      material: 'cotton',
      brand: null,
      personal_fit: null,
      anchor_count: 0,
      match_count: 0,
    });
    for (const entry of index) {
      expect(entry).not.toHaveProperty('id');
      expect(entry).not.toHaveProperty('uploadedImagePath');
      expect(entry).not.toHaveProperty('sketchImagePath');
    }
  });
});
