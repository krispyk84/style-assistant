// Home hero context line — Project Swiss Package 06 (#5, #17, #16).
//
// One short metadata line beneath the hero title that says, truthfully and
// only from data the slide already carries:
//
//   1. WHY this look is on Home (#5, provenance). The selection
//      (lib/home-outfit-selection.ts) only ever has two origins today:
//        - a week-plan entry → "Planned for today" (today's day key) or
//          "Planned" (an upcoming day — the slide's date line names the day);
//        - a saved favourite resurfaced by the formality/weather ranking →
//          "From your favourites".
//      There is NO "fresh recommendation for today" origin — Home never
//      generates — so no slide is ever described as chosen or scheduled for
//      today unless it is a real plan entry.
//   2. WHEN the look's own season framing conflicts with today's (#17) —
//      "Styled for spring" against a winter forecast — instead of implying it
//      was picked for today's weather. Only from existing metadata: the
//      brief's explicit season, else the weather season it was generated in,
//      else a stylist note that names exactly one season.
//   3. WHETHER the essential pieces resolved to the closet (#16) — "No closet
//      match for 2 pieces" — so "Wear this" is never the only signal about
//      wearability. Worded exactly like the Anatomy grid's own caption ("No
//      closet match"): it reports the matcher's result, never asserts the
//      garment is absent from the wardrobe (the Stone bomber case may be a
//      matching false negative — O-6, unverified). Ownership comes only from
//      a real matched ClosetItem, via the same buildLabeledPieces resolver
//      Outfit Details renders with — never a second matcher.
//
// Pure (no React Native, no lib/db import) so every branch is unit-tested.

import { buildLabeledPieces } from '@/components/cards/look-result-card-helpers';
import { formatSeasonLabel } from '@/lib/looks-filters';
import { joinMetadata } from '@/lib/look-provenance';
import type { ClosetItem } from '@/types/closet';
import type { LookRecommendation } from '@/types/look-request';
import type { WeatherSeason } from '@/types/weather';

/** Mirrors lib/home-outfit-selection.ts's HomeOutfitSlideKind (kept local so this module stays free of that file's lib/db import). */
export type HomeSlideKind = 'today' | 'upcoming' | 'curated';

export function homeProvenanceLabel(kind: HomeSlideKind): string {
  if (kind === 'today') return 'Planned for today';
  if (kind === 'upcoming') return 'Planned';
  return 'From your favourites';
}

const NOTE_SEASON_WORDS: Record<string, WeatherSeason> = {
  spring: 'spring',
  summer: 'summer',
  autumn: 'fall',
  winter: 'winter',
  // "fall" is deliberately absent: in a stylist note it is far more often a
  // verb ("the trousers fall cleanly") than a season.
};

/**
 * The season a stylist note frames the look for — only when it names exactly
 * one season (a note weighing two, "from winter into spring", frames neither).
 */
export function seasonNamedInNote(note: string | null | undefined): WeatherSeason | null {
  if (!note) return null;
  const found = new Set<WeatherSeason>();
  for (const match of note.toLowerCase().matchAll(/\b(spring|summer|autumn|winter)\b/g)) {
    found.add(NOTE_SEASON_WORDS[match[1]!]!);
  }
  return found.size === 1 ? [...found][0]! : null;
}

/** The look's own season framing: structured metadata first, the stylist note only as a fallback. */
export function lookSeasonFraming(structuredSeason: WeatherSeason | null | undefined, stylistNote: string | null | undefined): WeatherSeason | null {
  return structuredSeason ?? seasonNamedInNote(stylistNote);
}

/** "Styled for spring" — only when the look's framing is known AND differs from today's season. */
export function seasonConflictLabel(lookSeason: WeatherSeason | null, currentSeason: WeatherSeason | null): string | null {
  if (!lookSeason || !currentSeason || lookSeason === currentSeason) return null;
  return `Styled for ${formatSeasonLabel(lookSeason).toLowerCase()}`;
}

export function wearabilityLabel(unmatchedEssentialCount: number | null): string | null {
  if (unmatchedEssentialCount == null || unmatchedEssentialCount <= 0) return null;
  return `No closet match for ${unmatchedEssentialCount} ${unmatchedEssentialCount === 1 ? 'piece' : 'pieces'}`;
}

/**
 * How many essential pieces (starting piece, key pieces, shoes — not
 * accessories) the canonical resolver leaves without a closet match.
 * `null` while the closet has not loaded — never a claim from missing data.
 */
export function countUnmatchedEssentialPieces(params: {
  recommendation: LookRecommendation;
  closetItems: ClosetItem[] | null;
  anchorDescription?: string | null;
  anchorClosetItemId?: string | null;
  sensitivity?: number;
}): number | null {
  if (!params.closetItems) return null;
  // Defensive: a stored row may predate a field — never let one take the Home hero down.
  const recommendation: LookRecommendation = {
    ...params.recommendation,
    keyPieces: params.recommendation.keyPieces ?? [],
    shoes: params.recommendation.shoes ?? [],
    accessories: params.recommendation.accessories ?? [],
  };
  const pieces = buildLabeledPieces(
    recommendation,
    params.closetItems,
    undefined,
    params.anchorDescription ?? undefined,
    params.anchorClosetItemId ?? null,
    params.sensitivity,
  );
  // buildLabeledPieces labels accessory slots "Accessory N" — the only
  // non-essential slot it produces.
  return pieces.filter((piece) => !piece.label.startsWith('Accessory') && !piece.matchedClosetItem).length;
}

export function buildHomeOutfitContextLine(input: {
  kind: HomeSlideKind;
  lookSeason: WeatherSeason | null;
  currentSeason: WeatherSeason | null;
  unmatchedEssentialCount: number | null;
}): string {
  return joinMetadata([
    homeProvenanceLabel(input.kind),
    seasonConflictLabel(input.lookSeason, input.currentSeason),
    wearabilityLabel(input.unmatchedEssentialCount),
  ]);
}
