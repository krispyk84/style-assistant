import { describe, expect, it } from 'vitest';

import {
  applyLooksFilters,
  buildLooksFilterSummary,
  countActiveLooksFilters,
  DEFAULT_LOOKS_FILTER_STATE,
  formatSeasonLabel,
  type LooksFilterState,
} from '@/lib/looks-filters';

// ── Fixtures ─────────────────────────────────────────────────────────────────

type Item = { id: string; tier: 'business' | 'smart-casual' | 'casual'; season: 'winter' | 'spring' | 'summer' | 'fall' | null; date: string };

const ITEMS: Item[] = [
  { id: 'a', tier: 'business', season: 'winter', date: '2026-12-01' },
  { id: 'b', tier: 'smart-casual', season: 'winter', date: '2026-12-05' },
  { id: 'c', tier: 'smart-casual', season: 'summer', date: '2026-12-03' },
  { id: 'd', tier: 'casual', season: null, date: '2026-12-07' }, // closet item: no season
  { id: 'e', tier: 'smart-casual', season: 'winter', date: '2026-12-05' }, // same date as b — stability check
];

const accessors = {
  tier: (item: Item) => item.tier,
  season: (item: Item) => item.season,
  date: (item: Item) => item.date,
};

function state(overrides: Partial<LooksFilterState>): LooksFilterState {
  return { ...DEFAULT_LOOKS_FILTER_STATE, ...overrides };
}

// ── Summary + count ──────────────────────────────────────────────────────────

describe('buildLooksFilterSummary', () => {
  it('returns null when everything is at its default', () => {
    expect(buildLooksFilterSummary(DEFAULT_LOOKS_FILTER_STATE)).toBeNull();
    expect(countActiveLooksFilters(DEFAULT_LOOKS_FILTER_STATE)).toBe(0);
  });

  it('counts one active dimension and names it', () => {
    expect(buildLooksFilterSummary(state({ tier: 'smart-casual' }))).toBe('1 — Smart Casual');
    expect(countActiveLooksFilters(state({ tier: 'smart-casual' }))).toBe(1);
  });

  it('counts two active dimensions in the advisory example shape', () => {
    expect(buildLooksFilterSummary(state({ tier: 'smart-casual', season: 'winter' }))).toBe(
      '2 — Smart Casual · Winter',
    );
    expect(countActiveLooksFilters(state({ tier: 'smart-casual', season: 'winter' }))).toBe(2);
  });

  it('counts a non-default sort as an active dimension', () => {
    expect(buildLooksFilterSummary(state({ sort: 'oldest' }))).toBe('1 — Oldest first');
    expect(countActiveLooksFilters(state({ sort: 'oldest' }))).toBe(1);
  });

  it('counts all three dimensions when all are off default', () => {
    expect(buildLooksFilterSummary(state({ tier: 'casual', season: 'summer', sort: 'oldest' }))).toBe(
      '3 — Casual · Summer · Oldest first',
    );
    expect(countActiveLooksFilters(state({ tier: 'casual', season: 'summer', sort: 'oldest' }))).toBe(3);
  });
});

describe('formatSeasonLabel', () => {
  it('capitalises each season', () => {
    expect(formatSeasonLabel('winter')).toBe('Winter');
    expect(formatSeasonLabel('spring')).toBe('Spring');
    expect(formatSeasonLabel('summer')).toBe('Summer');
    expect(formatSeasonLabel('fall')).toBe('Fall');
  });
});

// ── Filter + sort application ────────────────────────────────────────────────

describe('applyLooksFilters', () => {
  it('returns everything in newest-first order at the defaults', () => {
    expect(applyLooksFilters(ITEMS, DEFAULT_LOOKS_FILTER_STATE, accessors).map((i) => i.id)).toEqual([
      'd', 'b', 'e', 'c', 'a',
    ]);
  });

  it('does not mutate the input array', () => {
    const before = [...ITEMS];
    applyLooksFilters(ITEMS, state({ sort: 'oldest' }), accessors);
    expect(ITEMS).toEqual(before);
  });

  it('filters by tier only', () => {
    expect(applyLooksFilters(ITEMS, state({ tier: 'smart-casual' }), accessors).map((i) => i.id)).toEqual([
      'b', 'e', 'c',
    ]);
  });

  it('filters by season only', () => {
    // 'd' carries no season, so it passes the winter filter alongside the
    // winter items (see the season-less test below) — newest first.
    expect(applyLooksFilters(ITEMS, state({ season: 'winter' }), accessors).map((i) => i.id)).toEqual([
      'd', 'b', 'e', 'a',
    ]);
  });

  it('a season filter neither includes nor excludes season-less (closet) items', () => {
    // 'd' carries no season, so it survives a winter filter alongside the
    // winter items — the pre-WP2 pill behaviour for the closet section.
    expect(applyLooksFilters(ITEMS, state({ season: 'summer' }), accessors).map((i) => i.id)).toEqual([
      'd', 'c',
    ]);
  });

  it('combines tier and season filters', () => {
    expect(
      applyLooksFilters(ITEMS, state({ tier: 'smart-casual', season: 'winter' }), accessors).map((i) => i.id),
    ).toEqual(['b', 'e']);
  });

  it('sorts oldest first when asked, keeping equal dates in input order', () => {
    expect(applyLooksFilters(ITEMS, state({ sort: 'oldest' }), accessors).map((i) => i.id)).toEqual([
      'a', 'c', 'b', 'e', 'd',
    ]);
  });

  it('keeps equal dates in input order for newest first too (stable sort)', () => {
    // 'b' precedes 'e' in the input and both share 2026-12-05.
    const result = applyLooksFilters(ITEMS, DEFAULT_LOOKS_FILTER_STATE, accessors).map((i) => i.id);
    expect(result.indexOf('b')).toBeLessThan(result.indexOf('e'));
  });

  it('returns an empty list when nothing matches', () => {
    expect(applyLooksFilters(ITEMS, state({ tier: 'business', season: 'summer' }), accessors)).toEqual([]);
  });
});
