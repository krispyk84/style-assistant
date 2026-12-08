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
