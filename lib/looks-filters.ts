// ── Looks gallery filtering, sorting, and the active-filter summary ────────
//
// WP2 (Looks gallery — Editorial Collection): the two rows of pill filters
// (formality + season) are replaced by one restrained filter control, and
// sorting (Newest / Oldest first) is added as a first-class filter
// dimension. This module is the pure core of that control so it stays
// directly unit-testable: filter state, the active-filter count and summary
// string, and the filter+sort application over a tab's items.
//
// Rules (ChatGPT advisory, adopted — see VESTURE_MIGRATION_TRACKER.md §21):
// - Filter and sort state are independent per tab (Favourites / History);
//   LooksScreen owns one LooksFilterState per tab.
// - An active filter must stay visible as a concise summary (e.g.
//   "2 — Smart casual · Winter") so the user never wonders why outfits
//   disappeared. The summary is null when everything is at its default.
// - Items with no season (closet-generated favourites) are neither
//   included nor excluded by a season filter — their season accessor
//   returns null and null passes any season filter, matching the old
//   pill behaviour (LooksFavouritesTab's pre-WP2 comment).

import { LOOK_TIER_OPTIONS, type LookTierSlug } from '@/types/look-request';
import type { WeatherSeason } from '@/types/weather';
import { formatTierLabel } from './outfit-utils';

export type LooksTierFilter = 'all' | LookTierSlug;
export type LooksSeasonFilter = 'all' | WeatherSeason;
export type LooksSort = 'newest' | 'oldest';

export type LooksFilterState = {
  tier: LooksTierFilter;
  season: LooksSeasonFilter;
  sort: LooksSort;
};

export const DEFAULT_LOOKS_FILTER_STATE: LooksFilterState = {
  tier: 'all',
  season: 'all',
  sort: 'newest',
};

export const LOOKS_TIER_FILTER_OPTIONS: { value: LooksTierFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  ...LOOK_TIER_OPTIONS.map((t) => ({ value: t as LooksTierFilter, label: formatTierLabel(t) })),
];

export const LOOKS_SEASON_FILTER_OPTIONS: { value: LooksSeasonFilter; label: string }[] = [
  { value: 'all', label: 'All Seasons' },
  { value: 'spring', label: 'Spring' },
  { value: 'summer', label: 'Summer' },
  { value: 'fall', label: 'Fall' },
  { value: 'winter', label: 'Winter' },
];

export const LOOKS_SORT_OPTIONS: { value: LooksSort; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
];

export function formatSeasonLabel(season: WeatherSeason): string {
  return season.charAt(0).toUpperCase() + season.slice(1);
}

/** How many filter dimensions are off their default — the Filter button's active indication. */
export function countActiveLooksFilters(state: LooksFilterState): number {
  return (
    (state.tier !== 'all' ? 1 : 0) +
    (state.season !== 'all' ? 1 : 0) +
    (state.sort !== 'newest' ? 1 : 0)
  );
}

/**
 * Concise active-selection summary, e.g. "2 — Smart casual · Winter".
 * Null when everything is at its default — the control then shows no
 * summary at all rather than a "no filters" line.
 */
export function buildLooksFilterSummary(state: LooksFilterState): string | null {
  const parts: string[] = [];
  if (state.tier !== 'all') parts.push(formatTierLabel(state.tier));
  if (state.season !== 'all') parts.push(formatSeasonLabel(state.season));
  if (state.sort !== 'newest') parts.push(state.sort === 'oldest' ? 'Oldest first' : 'Newest first');
  if (!parts.length) return null;
  return `${parts.length} — ${parts.join(' · ')}`;
}

/**
 * Apply a tab's filter state to its items: tier + season filtering, then
 * a stable sort by the accessor's date (equal dates keep input order).
 * The input array is never mutated.
 */
export function applyLooksFilters<T>(
  items: readonly T[],
  state: LooksFilterState,
  accessors: {
    tier: (item: T) => LookTierSlug;
    /** Null = the item carries no season (closet-generated outfits) — it passes any season filter. */
    season: (item: T) => WeatherSeason | null;
    /** ISO date string (savedAt / createdAt). Compared lexicographically, which orders ISO dates correctly. */
    date: (item: T) => string;
  },
): T[] {
  const filtered = items.filter((item) => {
    const tierMatch = state.tier === 'all' || accessors.tier(item) === state.tier;
    const season = accessors.season(item);
    const seasonMatch = state.season === 'all' || season === null || season === state.season;
    return tierMatch && seasonMatch;
  });
  const direction = state.sort === 'newest' ? -1 : 1;
  return [...filtered].sort(
    (a, b) => direction * accessors.date(a).localeCompare(accessors.date(b)),
  );
}
