import { describe, expect, it } from 'vitest';

import {
  buildHomeOutfitContextLine,
  countUnmatchedEssentialPieces,
  homeProvenanceLabel,
  lookSeasonFraming,
  seasonConflictLabel,
  seasonNamedInNote,
  wearabilityLabel,
} from '../home-outfit-context';
import type { ClosetItem } from '@/types/closet';
import type { LookRecommendation } from '@/types/look-request';

// Project Swiss Package 06 — the Home hero's context line, fixture data only.
//   #5  (acceptance 1): a planned-for-today look says so; a resurfaced look
//       is never described as planned/scheduled.
//   #17: a season-framed look against a different current season says so.
//   #16 (acceptance 2): unmatched essential pieces are stated, worded as the
//       matcher's result ("No closet match"), never as absence.

function closetItem(partial: Partial<ClosetItem> & { id: string; category: string }): ClosetItem {
  return {
    title: 'Item',
    brand: '',
    size: '',
    uploadedImageUrl: null,
    sketchImageUrl: null,
    sketchStatus: 'ready',
    savedAt: '',
    updatedAt: '',
    ...partial,
  };
}

const CLOSET: ClosetItem[] = [
  closetItem({ id: 'tee', category: 'T-Shirt', title: 'White Crew Neck Tee', primaryColor: 'white', colorFamily: 'white' as ClosetItem['colorFamily'], material: 'cotton' }),
  closetItem({ id: 'jeans', category: 'Denim', title: 'Indigo Straight Leg Jeans', primaryColor: 'indigo', colorFamily: 'blue' as ClosetItem['colorFamily'], material: 'denim' }),
  closetItem({ id: 'sneakers', category: 'Sneakers', title: 'White Leather Sneakers', primaryColor: 'white', colorFamily: 'white' as ClosetItem['colorFamily'], material: 'leather' }),
];

/** The Round 2 "Stone bomber" shape: the defining starting piece has no closet match. */
function stoneBomberLook(): LookRecommendation {
  return {
    tier: 'casual',
    title: 'Stone bomber',
    anchorItem: 'Stone cotton bomber jacket',
    keyPieces: [
      { display_name: 'White crew neck tee', metadata: { category: 'T-Shirt', color: 'white', material: 'cotton' } },
      { display_name: 'Indigo straight leg jeans', metadata: { category: 'Denim', color: 'indigo', material: 'denim' } },
    ],
    shoes: [{ display_name: 'White leather sneakers', metadata: { category: 'Sneakers', color: 'white', material: 'leather' } }],
    accessories: [{ display_name: 'Tortoiseshell sunglasses', metadata: { category: 'Sunglasses', color: 'brown' } }],
    fitNotes: [],
    whyItWorks: 'A light layer for spring evenings.',
    stylingDirection: '',
    detailNotes: [],
  } as unknown as LookRecommendation;
}

describe('provenance (#5, acceptance 1)', () => {
  it('a planned-for-today look carries clear provenance', () => {
    expect(homeProvenanceLabel('today')).toBe('Planned for today');
  });

  it('an upcoming planned look says planned (its own date line names the day)', () => {
    expect(homeProvenanceLabel('upcoming')).toBe('Planned');
  });

  it('with no plan, a resurfaced favourite is never described as planned, scheduled or chosen for today', () => {
    const label = homeProvenanceLabel('curated');
    expect(label).toBe('From your favourites');
    expect(label.toLowerCase()).not.toMatch(/plan|schedul|today/);
  });
});

describe('seasonal honesty (#17)', () => {
  it('flags a spring-framed look against a winter forecast', () => {
    expect(seasonConflictLabel('spring', 'winter')).toBe('Styled for spring');
  });

  it('says nothing when the seasons agree, or when either side is unknown', () => {
    expect(seasonConflictLabel('winter', 'winter')).toBeNull();
    expect(seasonConflictLabel(null, 'winter')).toBeNull();
    expect(seasonConflictLabel('spring', null)).toBeNull();
  });

  it('structured season metadata wins over the stylist note', () => {
    expect(lookSeasonFraming('winter', 'A light layer for spring evenings.')).toBe('winter');
  });

  it('falls back to a stylist note only when it names exactly one season', () => {
    expect(lookSeasonFraming(null, 'A light layer for spring evenings.')).toBe('spring');
    expect(seasonNamedInNote('Bridges late winter into spring.')).toBeNull();
    expect(seasonNamedInNote('Soft texture for a cool, overcast morning.')).toBeNull();
    // "fall" as a verb is never read as the season.
    expect(seasonNamedInNote('The trousers fall cleanly over the shoe.')).toBeNull();
    expect(seasonNamedInNote('Warm autumn tones.')).toBe('fall');
  });
});

describe('wearability honesty (#16, acceptance 2)', () => {
  it('counts the unmatched starting piece — the Stone bomber case — through the canonical resolver', () => {
    const count = countUnmatchedEssentialPieces({ recommendation: stoneBomberLook(), closetItems: CLOSET });
    expect(count).toBe(1);
    expect(wearabilityLabel(count)).toBe('No closet match for 1 piece');
  });

  it('a starting piece picked directly from the closet counts as matched (direct id, never a guess)', () => {
    const closet = [...CLOSET, closetItem({ id: 'bomber', category: 'Jacket', title: 'Stone Bomber' })];
    expect(countUnmatchedEssentialPieces({ recommendation: stoneBomberLook(), closetItems: closet, anchorClosetItemId: 'bomber' })).toBe(0);
  });

  it('accessories never count against wearability', () => {
    const look = stoneBomberLook();
    expect(countUnmatchedEssentialPieces({ recommendation: { ...look, anchorItem: '' }, closetItems: CLOSET })).toBe(0);
  });

  it('makes no claim before the closet has loaded', () => {
    expect(countUnmatchedEssentialPieces({ recommendation: stoneBomberLook(), closetItems: null })).toBeNull();
    expect(wearabilityLabel(null)).toBeNull();
  });

  it('wording reports the match result, never asserts the garment is missing', () => {
    const label = wearabilityLabel(2)!;
    expect(label).toBe('No closet match for 2 pieces');
    expect(label.toLowerCase()).not.toMatch(/missing|don't own|not owned|absent/);
  });

  it('survives a legacy stored row without piece arrays', () => {
    const legacy = { tier: 'casual', title: 'Old look', anchorItem: '' } as unknown as LookRecommendation;
    expect(countUnmatchedEssentialPieces({ recommendation: legacy, closetItems: CLOSET })).toBe(0);
  });
});

describe('buildHomeOutfitContextLine', () => {
  it('joins provenance, season conflict and wearability with the house separator', () => {
    expect(
      buildHomeOutfitContextLine({ kind: 'curated', lookSeason: 'spring', currentSeason: 'winter', unmatchedEssentialCount: 1 }),
    ).toBe('From your favourites · Styled for spring · No closet match for 1 piece');
  });

  it('a fully matched, in-season plan for today is just its provenance', () => {
    expect(buildHomeOutfitContextLine({ kind: 'today', lookSeason: 'winter', currentSeason: 'winter', unmatchedEssentialCount: 0 })).toBe(
      'Planned for today',
    );
  });
});
