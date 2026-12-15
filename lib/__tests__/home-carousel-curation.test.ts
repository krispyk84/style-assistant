import { describe, expect, it } from 'vitest';

import { curateHomeCarousel, garmentSignature, signatureSimilarity, type CurationCandidate } from '../home-carousel-curation';
import type { LookRecommendation, LookTierSlug } from '@/types/look-request';

// Project Swiss Package 06 (#15, #2; acceptance 3): from EXISTING looks only,
// the curated carousel favours useful variety over a straight top-N, keeps
// relevance as the lead signal, never shows a broken image ahead of a ready
// one, and prefers newer saves on a tie. Fixture data only.

function recommendation(anchor: string, pieces: string[], shoes: string): LookRecommendation {
  return {
    tier: 'casual',
    title: anchor,
    anchorItem: anchor,
    keyPieces: pieces.map((display_name) => ({ display_name, metadata: null })),
    shoes: [{ display_name: shoes, metadata: null }],
    accessories: [],
  } as unknown as LookRecommendation;
}

function candidate(
  id: string,
  relevance: number,
  rec: LookRecommendation,
  overrides: Partial<CurationCandidate> = {},
): CurationCandidate {
  return {
    id,
    relevance,
    tier: 'casual' as LookTierSlug,
    savedAt: '2026-12-01T10:00:00.000Z',
    sketchImageUrl: `file:///${id}.jpg`,
    recommendation: rec,
    ...overrides,
  };
}

/** The Round 2 formula: short jacket, simple top, jeans, casual footwear. */
const jacketFormula = (anchor: string) => recommendation(anchor, ['White tee', 'Indigo jeans'], 'White sneakers');

describe('garment signature', () => {
  it("reduces a look to its garment groups via the closet matcher's taxonomy", () => {
    const signature = garmentSignature(jacketFormula('Stone bomber jacket'));
    expect([...signature].sort()).toEqual(['denim', 'jacket', 'sneakers', 'tee']);
  });

  it('identical formulas are fully similar; disjoint ones not at all', () => {
    const a = garmentSignature(jacketFormula('Stone bomber jacket'));
    const b = garmentSignature(jacketFormula('Olive field jacket'));
    const c = garmentSignature(recommendation('Charcoal wool suit', ['White dress shirt', 'Silk tie'], 'Black oxford shoes'));
    expect(signatureSimilarity(a, b)).toBe(1);
    expect(signatureSimilarity(a, c)).toBe(0);
  });
});

describe('curateHomeCarousel (#15)', () => {
  it('does not fill every slot with one formula when distinct looks exist (the Round 2 4-of-5 case)', () => {
    const pool = [
      candidate('j1', 1004, jacketFormula('Stone bomber jacket')),
      candidate('j2', 1004, jacketFormula('Olive field jacket')),
      candidate('j3', 1004, jacketFormula('Navy harrington jacket')),
      candidate('j4', 1004, jacketFormula('Black suede jacket')),
      candidate('knit', 1002, recommendation('Grey merino crewneck', ['Charcoal wool trousers'], 'Brown suede loafers')),
      candidate('coat', 1002, recommendation('Camel overcoat', ['Navy oxford shirt', 'Grey flannel trousers'], 'Brown leather boots')),
    ];
    const picked = curateHomeCarousel(pool, 5).map((c) => c.id);
    expect(picked).toHaveLength(5);
    // The most relevant look still leads.
    expect(picked[0]).toBe('j1');
    // Both distinct looks earn a slot, ahead of the third copy of the formula.
    expect(picked.slice(0, 3)).toEqual(expect.arrayContaining(['knit', 'coat']));
    expect(picked.filter((id) => id.startsWith('j')).length).toBe(3);
  });

  it('a ready illustration still always outranks a pending one (relevance bonus dwarfs variety)', () => {
    const pool = [
      candidate('ready-a', 1000, jacketFormula('Stone bomber jacket')),
      candidate('ready-b', 1000, jacketFormula('Olive field jacket')),
      candidate('pending-distinct', 4, recommendation('Charcoal wool suit', ['White dress shirt'], 'Black oxford shoes'), { sketchImageUrl: null }),
    ];
    expect(curateHomeCarousel(pool, 3).map((c) => c.id)).toEqual(['ready-a', 'ready-b', 'pending-distinct']);
  });

  it('prefers the newer save between otherwise equal looks (#2 — newer personalized artwork)', () => {
    const pool = [
      candidate('older', 1002, jacketFormula('Stone bomber jacket'), { savedAt: '2026-06-01T10:00:00.000Z' }),
      candidate('newer', 1002, jacketFormula('Stone bomber jacket'), { savedAt: '2026-12-10T10:00:00.000Z' }),
    ];
    expect(curateHomeCarousel(pool, 2).map((c) => c.id)).toEqual(['newer', 'older']);
  });

  it('never shows the same artwork twice', () => {
    const pool = [
      candidate('a', 1004, jacketFormula('Stone bomber jacket'), { sketchImageUrl: 'file:///same.jpg' }),
      candidate('b', 1003, jacketFormula('Stone bomber jacket'), { sketchImageUrl: 'file:///same.jpg' }),
    ];
    expect(curateHomeCarousel(pool, 5).map((c) => c.id)).toEqual(['a']);
  });

  it('only reorders the existing pool — never invents or drops a look beyond the cap', () => {
    const pool = Array.from({ length: 8 }, (_, i) => candidate(`s${i}`, 1000 + (i % 3), jacketFormula(`Jacket ${i}`)));
    const picked = curateHomeCarousel(pool, 5);
    expect(picked).toHaveLength(5);
    expect(new Set(picked.map((c) => c.id)).size).toBe(5);
    for (const c of picked) expect(pool).toContain(c);
  });

  it('is deterministic', () => {
    const pool = [
      candidate('x', 1002, jacketFormula('Stone bomber jacket')),
      candidate('y', 1002, jacketFormula('Olive field jacket')),
      candidate('z', 1002, recommendation('Grey merino crewneck', ['Charcoal wool trousers'], 'Brown suede loafers')),
    ];
    expect(curateHomeCarousel(pool, 3).map((c) => c.id)).toEqual(curateHomeCarousel([...pool].reverse(), 3).map((c) => c.id));
  });
});
