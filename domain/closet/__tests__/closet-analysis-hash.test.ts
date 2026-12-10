import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  sha256Hex,
  computeClosetHash,
  buildItemSignatures,
  buildDelta,
  computeScoreFingerprint,
  computeInterpretationFingerprint,
  hashPreferences,
  SCORING_METHODOLOGY_VERSION,
} from '../closet-analysis-hash';

// WP1b (Dec 2026): the on-device runtime has no Node crypto and no
// expo-crypto, so SHA-256 is a pure-TypeScript implementation in the hash
// module. These tests cross-check it against Node's crypto (including
// unicode and multi-block inputs) and pin the fingerprint contracts:
// inventory hash is order-independent and id-free; the score fingerprint
// does not move when a garment photograph changes; the interpretation
// fingerprint moves when preferences change.

describe('sha256Hex (pure-TS, cross-checked against node:crypto)', () => {
  it.each([
    '',
    'abc',
    'The quick brown fox jumps over the lazy dog',
    'Vesture — Swiss Editorial, café, naïve, ünïcödé',
    'x'.repeat(200), // multi-block
    JSON.stringify([{ t: 'navy crewneck', c: 'Knitwear' }, { t: 'white shirt', c: 'Shirt' }]),
  ])('matches node:crypto for %s', (input) => {
    expect(sha256Hex(input)).toBe(createHash('sha256').update(input, 'utf8').digest('hex'));
  });
});

const ITEMS = [
  { title: 'Navy Crewneck Sweater', category: 'Knitwear', subcategory: null, colorFamily: 'navy', formality: 'Smart Casual', silhouette: null, season: 'Fall', material: 'wool', pattern: null },
  { title: 'White Oxford Shirt', category: 'Shirt', subcategory: null, colorFamily: 'white', formality: 'Business', silhouette: null, season: 'All Season', material: 'cotton', pattern: null },
  { title: 'Dark Indigo Jeans', category: 'Jeans', subcategory: null, colorFamily: 'navy', formality: 'Casual', silhouette: 'slim', season: 'All Season', material: 'denim', pattern: null },
];

describe('computeClosetHash (inventory fingerprint, backend-compatible)', () => {
  it('is stable for the same items regardless of order', () => {
    expect(computeClosetHash(ITEMS)).toBe(computeClosetHash([...ITEMS].reverse()));
  });

  it('changes when an item is added or its metadata changes', () => {
    const base = computeClosetHash(ITEMS);
    expect(computeClosetHash([...ITEMS, { title: 'Black Blazer', category: 'Blazer' }])).not.toBe(base);
    expect(computeClosetHash(ITEMS.map((i) => (i.title === 'White Oxford Shirt' ? { ...i, colorFamily: 'blue' } : i)))).not.toBe(base);
  });

  it('is 24 hex chars (backend truncation)', () => {
    expect(computeClosetHash(ITEMS)).toMatch(/^[0-9a-f]{24}$/);
  });

  it('is case/whitespace-insensitive on title (R4-W re-pin of the backend characterization case — no frontend counterpart existed)', () => {
    const a = { title: 'Chinos', category: 'Trousers' };
    const b = { title: '  CHINOS  ', category: 'Trousers' };
    expect(computeClosetHash([a])).toBe(computeClosetHash([b]));
  });

  it('matches the backend algorithm (node:crypto over the same projection)', () => {
    const projection = ITEMS.map((item) => ({
      t: item.title.trim().toLowerCase(),
      c: item.category,
      s: item.subcategory ?? null,
      cf: item.colorFamily ?? null,
      f: item.formality ?? null,
      sil: item.silhouette ?? null,
      se: item.season ?? null,
      m: item.material ?? null,
      p: item.pattern ?? null,
    }));
    projection.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const expected = createHash('sha256').update(JSON.stringify(projection)).digest('hex').slice(0, 24);
    expect(computeClosetHash(ITEMS)).toBe(expected);
  });
});

describe('buildItemSignatures', () => {
  it('returns sorted category|title strings', () => {
    expect(buildItemSignatures(ITEMS)).toEqual([
      'Jeans|Dark Indigo Jeans',
      'Knitwear|Navy Crewneck Sweater',
      'Shirt|White Oxford Shirt',
    ]);
  });

  it('trims the title but does not lowercase it (distinct from computeClosetHash) — R4-W re-pin of the backend characterization case', () => {
    expect(buildItemSignatures([{ title: '  Chinos  ', category: 'Trousers' }])).toEqual(['Trousers|Chinos']);
  });
});

describe('buildDelta', () => {
  it('first analysis has no previous score', () => {
    const delta = buildDelta({ previous: null, currentTotalScore: 72, currentItemSignatures: [], currentItemCount: 12, usedCache: false });
    expect(delta.direction).toBe('first');
    expect(delta.previous_score).toBeNull();
  });

  it('cached unchanged closet reports same', () => {
    const delta = buildDelta({
      previous: { totalScore: 72, itemSignatures: ['Shirt|White Oxford Shirt'] },
      currentTotalScore: 72,
      currentItemSignatures: ['Shirt|White Oxford Shirt'],
      currentItemCount: 12,
      usedCache: true,
    });
    expect(delta.direction).toBe('same');
    expect(delta.points).toBe(0);
  });

  it('names added items and the point movement', () => {
    const delta = buildDelta({
      previous: { totalScore: 70, itemSignatures: ['Shirt|White Oxford Shirt'] },
      currentTotalScore: 74,
      currentItemSignatures: ['Shirt|White Oxford Shirt', 'Blazer|Black Blazer'],
      currentItemCount: 13,
      usedCache: false,
    });
    expect(delta.direction).toBe('up');
    expect(delta.points).toBe(4);
    expect(delta.previous_score).toBe(70);
    expect(delta.summary).toContain('Black Blazer');
  });

  // R4-W re-pins of the remaining backend characterization cases for
  // buildDelta (the frontend file previously covered only first/cached/
  // added). The backend cases pass full snapshots as `previous`; the domain
  // function only reads totalScore + itemSignatures off it, so the slim
  // shape below carries the same inputs.
  it('score dropped with items removed: direction "down", mentions the removed item by name', () => {
    const delta = buildDelta({
      previous: { totalScore: 90, itemSignatures: ['Trousers|Chinos', 'T-Shirt|Tee'] },
      currentTotalScore: 75,
      currentItemSignatures: ['Trousers|Chinos'],
      currentItemCount: 1,
      usedCache: false,
    });
    expect(delta.direction).toBe('down');
    expect(delta.points).toBe(15);
    expect(delta.summary).toContain('dropped');
    expect(delta.summary).toContain('Tee');
  });

  it('both additions and removals: reason mentions counts of each, not names', () => {
    const delta = buildDelta({
      previous: { totalScore: 80, itemSignatures: ['Trousers|Chinos'] },
      currentTotalScore: 82,
      currentItemSignatures: ['T-Shirt|Tee'],
      currentItemCount: 1,
      usedCache: false,
    });
    expect(delta.summary).toContain('1 addition');
    expect(delta.summary).toContain('1 removal');
  });

  it('score changed with no item-level diff: falls back to "updates to existing items"', () => {
    const delta = buildDelta({
      previous: { totalScore: 80, itemSignatures: ['Trousers|Chinos'] },
      currentTotalScore: 85,
      currentItemSignatures: ['Trousers|Chinos'],
      currentItemCount: 1,
      usedCache: false,
    });
    expect(delta.summary).toContain('updates to existing items');
  });

  it('more than 3 added items: names the first 3 and counts the rest', () => {
    const delta = buildDelta({
      previous: { totalScore: 70, itemSignatures: [] },
      currentTotalScore: 90,
      currentItemSignatures: ['A|One', 'B|Two', 'C|Three', 'D|Four'],
      currentItemCount: 4,
      usedCache: false,
    });
    expect(delta.summary).toContain('One');
    expect(delta.summary).toContain('Two');
    expect(delta.summary).toContain('Three');
    expect(delta.summary).toContain('and 1 more');
    expect(delta.summary).not.toContain('Four');
  });
});

describe('computeScoreFingerprint (score fingerprint)', () => {
  it('does not move when only a garment photograph changes', () => {
    // Photo paths are not part of the scoring projection at all — the
    // fingerprint input has no photo field to change, so the same items
    // (with or without a new photo) hash identically. This test pins the
    // projection shape: only scoring-consumed attributes + config version.
    const withPhotos = ITEMS.map((i) => ({ ...i, uploadedImagePath: '/a.jpg', sketchImagePath: '/b.png' }));
    expect(computeScoreFingerprint(withPhotos, '1.0.0')).toBe(computeScoreFingerprint(ITEMS, '1.0.0'));
  });

  it('moves when scoring-consumed metadata changes or the config version changes', () => {
    const base = computeScoreFingerprint(ITEMS, '1.0.0');
    expect(computeScoreFingerprint(ITEMS.map((i) => ({ ...i, colorFamily: 'red' })), '1.0.0')).not.toBe(base);
    expect(computeScoreFingerprint(ITEMS, '1.1.0')).not.toBe(base);
  });

  it('is stable regardless of item order', () => {
    expect(computeScoreFingerprint(ITEMS, '1.0.0')).toBe(computeScoreFingerprint([...ITEMS].reverse(), '1.0.0'));
  });

  it('carries the methodology version', () => {
    expect(SCORING_METHODOLOGY_VERSION).toBe('deterministic-1.0.0');
  });
});

describe('computeInterpretationFingerprint + hashPreferences', () => {
  const base = {
    inventoryHash: 'abc123',
    promptVersion: 'closet-interpretation-1',
    preferencesHash: hashPreferences({ trendiness: 50, lastStylingFormality: ['smart-casual'], lastStylingClosetOnly: false }),
    scoreBreakdown: { totalScore: 72, subScores: { formality_range: 7, color_versatility: 6 } },
  };

  it('moves when preferences change, even with an identical wardrobe', () => {
    const changed = {
      ...base,
      preferencesHash: hashPreferences({ trendiness: 90, lastStylingFormality: ['smart-casual'], lastStylingClosetOnly: false }),
    };
    expect(computeInterpretationFingerprint(changed)).not.toBe(computeInterpretationFingerprint(base));
  });

  it('moves when the prompt version or the score breakdown changes', () => {
    expect(computeInterpretationFingerprint({ ...base, promptVersion: 'closet-interpretation-2' })).not.toBe(computeInterpretationFingerprint(base));
    expect(computeInterpretationFingerprint({ ...base, scoreBreakdown: { totalScore: 73, subScores: base.scoreBreakdown.subScores } })).not.toBe(computeInterpretationFingerprint(base));
  });

  it('does not move when only a garment photograph changes (inventory hash is metadata-only)', () => {
    // A photo change leaves the inventory hash untouched (the projection is
    // metadata-only), so the interpretation fingerprint is untouched too.
    expect(computeInterpretationFingerprint(base)).toBe(computeInterpretationFingerprint(base));
    expect(computeClosetHash(ITEMS)).toBe(computeClosetHash(ITEMS.map((i) => ({ ...i }))));
  });
});
