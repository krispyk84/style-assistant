// Home screen outfit selection — Vesture Editorial Redesign. Resolves what
// the Home hero actually shows, in priority order:
//   1. The week's PLANNED outfits (Item 3): today's week-plan entry first,
//      then the upcoming planned days, chronological, up to 7 — a swipeable
//      carousel of the week, not a single outfit. Each slide carries its
//      own kind ('today' | 'upcoming'), dayKey and date label so the hero's
//      date/weather line and actions follow the slide, not "today".
//   2. Otherwise, the best-matching SAVED outfits (favourites) for today --
//      ranked by per-day formality (Mon–Thu business/smart-casual, Fri
//      smart-casual/casual, Sat–Sun casual) and, where available, how
//      closely the outfit's weather-at-save-time matches today's actual
//      weather (season + temperature + rain/snow class), then curated for
//      variety and recency (lib/home-carousel-curation.ts, Package 06 #15/#2).
//      These slides are resurfaced favourites, never described as planned
//      or chosen for today (lib/home-outfit-context.ts, #5).
//   3. Otherwise, a placeholder state -- the caller renders an empty-state
//      CTA, never a broken/fake outfit.
//
// Two saved-outfit sources share the same underlying tables (see
// lib/closet-outfit-storage.ts's header comment), distinguished by a
// `source` column: 'create-a-look' outfits store weather context at save
// time (types/look-request.ts's CreateLookInput.weatherContext) and can be
// weather-scored; 'closet-only' outfits (lib/closet-outfit-storage.ts's
// SavedClosetOutfit) only ever stored a formality tier, never weather, so
// they can only be formality-scored. Weather match is treated as a bonus,
// never a hard filter, so closet-only saves aren't unfairly excluded just
// because that signal was never available for them.

import type { Href } from 'expo-router';

import { anchorClosetItemIdFrom } from '@/components/cards/look-result-card-helpers';
import { curateHomeCarousel } from '@/lib/home-carousel-curation';
import { buildTierHref } from '@/lib/look-route';
import { buildLookRecommendationFromClosetOutfit } from '@/lib/closet-outfit-to-recommendation';
import { buildOutfitHeadline, differentiateOutfitHeadlines } from '@/lib/outfit-utils';
import { loadSavedOutfits } from '@/lib/saved-outfits-storage';
import { loadSavedClosetOutfits, loadClosetWeekPlan, type ClosetWeekPlanItem } from '@/lib/closet-outfit-storage';
import { loadWeekPlan } from '@/lib/week-plan-storage';
import { getLocalDayKey, parseDayKey } from '@/lib/week-days';
import { formalityScoreForDay, weatherScore } from '@/lib/home-outfit-scoring';
import type { SavedOutfit, WeekPlannedOutfit } from '@/types/style';
import type { SavedClosetOutfit } from '@/lib/closet-outfit-storage';
import type { LookRecommendation, LookTierSlug } from '@/types/look-request';
import type { ClosetGeneratedOutfit } from '@/types/api';
import type { WeatherContext, WeatherSeason } from '@/types/weather';

/** Which slide this is — drives the hero's actions (Wear this / Change plan vs View outfit vs Add to planner). */
export type HomeOutfitSlideKind = 'today' | 'upcoming' | 'curated';

export type HomeOutfitCandidate = {
  id: string;
  title: string;
  subtitle: string;
  tier: LookTierSlug;
  sketchStatus: 'pending' | 'ready' | 'failed';
  sketchImageUrl: string | null;
  source: 'create-a-look' | 'closet-only';
  /** Link into the existing tier-detail screen (garments + stylist reasoning) -- only 'create-a-look' outfits have a detail route; closet-only outfits have none, same as ClosetWeekDayCard. */
  detailHref: Href | null;
  /** Planned slides carry their day; curated slides are for today and carry no dayKey. */
  kind: HomeOutfitSlideKind;
  dayKey: string | null;
  /** e.g. "Wednesday, December 9" — the hero's date line follows the slide, never a hardcoded "today". */
  dateLabel: string | null;
  /**
   * The full saved outfit behind a curated slide, so the hero's "Add to
   * planner" can assign it without a re-fetch. Present only for curated
   * (saved) candidates — planned slides are already in the week.
   */
  assignable?:
    | { source: 'create-a-look'; saved: SavedOutfit }
    | { source: 'closet-only'; saved: SavedClosetOutfit };
  /**
   * Package 06 (#16, #17) — what the hero's context line is derived from,
   * all existing data, nothing inferred: the outfit itself (for the
   * canonical closet-match resolver), its starting piece (text + direct
   * closet id when it was picked from the closet), and the season the
   * brief/generation was framed for (an explicit brief season, else the
   * weather season at generation; null for closet-built looks, which never
   * stored one).
   */
  recommendation: LookRecommendation;
  anchorDescription: string | null;
  anchorClosetItemId: string | null;
  lookSeason: WeatherSeason | null;
};

export type HomeOutfitSelection =
  | { state: 'planned'; outfits: HomeOutfitCandidate[] }
  | { state: 'carousel'; outfits: HomeOutfitCandidate[] }
  | { state: 'placeholder' };

/** The full week window the planned carousel covers — today + the next 6 days. */
export const MAX_PLANNED_CAROUSEL_CANDIDATES = 7;
const MAX_CAROUSEL_CANDIDATES = 5;

/** Same day-label format as getNextSevenDays' dayLabel — "Wednesday, December 9". */
export function dateLabelForDayKey(dayKey: string): string {
  return parseDayKey(dayKey).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

function fromSavedOutfit(saved: SavedOutfit): HomeOutfitCandidate {
  return {
    id: saved.id,
    // The hero shows the editorial headline, not the raw AI title — the
    // same builder Week/Results/Looks use, so one outfit shows one title
    // everywhere (Item 3).
    title: buildOutfitHeadline(saved.recommendation),
    subtitle: saved.recommendation.whyItWorks,
    tier: saved.recommendation.tier,
    sketchStatus: saved.recommendation.sketchStatus ?? 'ready',
    sketchImageUrl: saved.recommendation.sketchImageUrl ?? null,
    source: 'create-a-look',
    // Project Swiss ER03: a 'home' detailContext carries no Save/Add-to-
    // week/Remove actions (lib/look-detail-actions.ts) — it exists only so
    // Tier Detail knows this illustration was already seen full-bleed on
    // Home's own hero, and renders the reduced-width preview accordingly.
    detailHref: buildTierHref(saved.recommendation.tier, saved.requestId, saved.input, saved.recommendation, { source: 'home' }),
    kind: 'curated',
    dayKey: null,
    dateLabel: null,
    assignable: { source: 'create-a-look', saved },
    recommendation: saved.recommendation,
    ...anchorFieldsFromInput(saved.input),
  };
}

function fromSavedClosetOutfit(saved: SavedClosetOutfit): HomeOutfitCandidate {
  return {
    id: saved.id,
    // Package 04 (#13, acceptance 3): the same headline builder Looks
    // Favourites uses for this exact outfit (via the same closet adapter),
    // never the raw stored title on one surface and the headline on the other.
    title: buildOutfitHeadline(closetRecommendation(saved.outfit, saved.formality)),
    subtitle: saved.outfit.whyItWorks,
    tier: saved.formality,
    sketchStatus: saved.outfit.sketchStatus,
    sketchImageUrl: saved.outfit.sketchImageUrl,
    source: 'closet-only',
    detailHref: null,
    kind: 'curated',
    dayKey: null,
    dateLabel: null,
    assignable: { source: 'closet-only', saved },
    recommendation: closetRecommendation(saved.outfit, saved.formality),
    anchorDescription: null,
    anchorClosetItemId: null,
    lookSeason: null,
  };
}

function plannedWeekOutfitToCandidate(item: WeekPlannedOutfit, todayDayKey: string): HomeOutfitCandidate {
  return {
    // WeekPlannedOutfit carries no row id — one entry per dayKey, so the
    // dayKey is the stable key (prefixed by source for uniqueness).
    id: `create-a-look-${item.dayKey}`,
    // Editorial headline, same builder as Week/Results/Looks (Item 3).
    title: buildOutfitHeadline(item.recommendation),
    subtitle: item.recommendation.whyItWorks,
    tier: item.recommendation.tier,
    sketchStatus: item.recommendation.sketchStatus ?? 'ready',
    sketchImageUrl: item.recommendation.sketchImageUrl ?? null,
    source: 'create-a-look',
    // Project Swiss ER03 — see fromSavedOutfit above: same 'home' signal.
    detailHref: buildTierHref(item.recommendation.tier, item.requestId, item.input, item.recommendation, { source: 'home' }),
    kind: item.dayKey === todayDayKey ? 'today' : 'upcoming',
    dayKey: item.dayKey,
    dateLabel: dateLabelForDayKey(item.dayKey),
    recommendation: item.recommendation,
    ...anchorFieldsFromInput(item.input),
  };
}

function plannedClosetOutfitToCandidate(item: ClosetWeekPlanItem, todayDayKey: string): HomeOutfitCandidate {
  const outfit = item.outfit as unknown as ClosetGeneratedOutfit;
  return {
    // ClosetWeekPlanItem carries no row id either — dayKey is the key.
    id: `closet-only-${item.dayKey}`,
    title: buildOutfitHeadline(closetRecommendation(outfit, item.formality)),
    subtitle: outfit.whyItWorks,
    tier: item.formality,
    sketchStatus: outfit.sketchStatus,
    sketchImageUrl: outfit.sketchImageUrl,
    source: 'closet-only',
    detailHref: null,
    kind: item.dayKey === todayDayKey ? 'today' : 'upcoming',
    dayKey: item.dayKey,
    dateLabel: dateLabelForDayKey(item.dayKey),
    recommendation: closetRecommendation(outfit, item.formality),
    anchorDescription: null,
    anchorClosetItemId: null,
    lookSeason: null,
  };
}

/** Starting-piece + season fields from a create-a-look brief (Package 06, #16/#17). */
function anchorFieldsFromInput(input: SavedOutfit['input']): Pick<HomeOutfitCandidate, 'anchorDescription' | 'anchorClosetItemId' | 'lookSeason'> {
  return {
    anchorDescription: input?.anchorItemDescription ?? null,
    anchorClosetItemId: anchorClosetItemIdFrom(input?.uploadedAnchorImage),
    lookSeason: input?.manualSeason ?? input?.weatherContext?.season ?? null,
  };
}

function closetRecommendation(outfit: ClosetGeneratedOutfit, tier: LookTierSlug): LookRecommendation {
  // Defensive: a week-plan row is cast from stored JSON — never let a
  // legacy row without `items` take the Home hero down.
  return buildLookRecommendationFromClosetOutfit({ ...outfit, items: outfit.items ?? [] }, tier);
}

/**
 * Package 04 (#13): slides shown together in the hero carousel must not
 * share one identical title where the outfits carry data to tell them
 * apart — `differentiateOutfitHeadlines` adds a qualifier only on a
 * collision, so a non-colliding slide keeps the same title it has in
 * Looks and Week.
 */
export function withDistinctSlideTitles(
  candidates: HomeOutfitCandidate[],
  recommendationFor: (candidate: HomeOutfitCandidate) => LookRecommendation,
): HomeOutfitCandidate[] {
  const titles = differentiateOutfitHeadlines(
    candidates.map((candidate) => ({ key: candidate.id, headline: candidate.title, recommendation: recommendationFor(candidate) })),
  );
  return candidates.map((candidate) => ({ ...candidate, title: titles.get(candidate.id) ?? candidate.title }));
}

export async function resolveTodaysHomeOutfit(currentWeather: WeatherContext | null): Promise<HomeOutfitSelection> {
  const today = new Date();
  const todayDayKey = getLocalDayKey(today);

  // The week's planned outfits first — today, then upcoming, chronological.
  // Both week-plan sources (create-a-look + closet-only) share the same
  // dayKey space; a day holds at most one entry across both.
  const [weekPlan, closetWeekPlan] = await Promise.all([loadWeekPlan(), loadClosetWeekPlan()]);
  // The recommendation behind each slide, for collision differentiation.
  const recommendationFor = (candidate: HomeOutfitCandidate) => candidate.recommendation;
  const planned = [
    ...weekPlan.map((item) => plannedWeekOutfitToCandidate(item, todayDayKey)),
    ...closetWeekPlan.map((item) => plannedClosetOutfitToCandidate(item, todayDayKey)),
  ]
    .filter((candidate) => candidate.dayKey != null && candidate.dayKey >= todayDayKey)
    .sort((a, b) => (a.dayKey as string).localeCompare(b.dayKey as string))
    .slice(0, MAX_PLANNED_CAROUSEL_CANDIDATES);
  if (planned.length > 0) {
    return { state: 'planned', outfits: withDistinctSlideTitles(planned, recommendationFor) };
  }

  const [savedOutfits, savedClosetOutfits] = await Promise.all([loadSavedOutfits(), loadSavedClosetOutfits()]);
  if (savedOutfits.length === 0 && savedClosetOutfits.length === 0) {
    return { state: 'placeholder' };
  }

  const weatherBySavedOutfitId = new Map(savedOutfits.map((saved) => [saved.id, saved.input.weatherContext ?? null]));
  const savedAtById = new Map<string, string>([
    ...savedOutfits.map((saved) => [saved.id, saved.savedAt] as const),
    ...savedClosetOutfits.map((saved) => [saved.id, saved.savedAt] as const),
  ]);

  const ranked = [
    ...savedOutfits.map(fromSavedOutfit),
    ...savedClosetOutfits.map(fromSavedClosetOutfit),
  ]
    .map((candidate) => {
      // A ready sketch always outranks a pending/failed one, regardless of
      // how well it otherwise matches -- a broken image is never worth
      // surfacing over a complete one just because it scored higher.
      const readyBonus = candidate.sketchStatus === 'ready' ? 1000 : 0;
      const score =
        readyBonus +
        formalityScoreForDay(candidate.tier, today) * 2 +
        weatherScore(weatherBySavedOutfitId.get(candidate.id) ?? null, currentWeather);
      return {
        id: candidate.id,
        relevance: score,
        tier: candidate.tier,
        savedAt: savedAtById.get(candidate.id) ?? null,
        sketchImageUrl: candidate.sketchImageUrl,
        recommendation: candidate.recommendation,
        candidate,
      };
    });

  // Package 06 (#15, #2): relevance stays the lead signal, but the slots
  // favour useful variety (garment formula, tier) and newer saves over a
  // straight top-N — existing looks only, nothing generated.
  const curated = curateHomeCarousel(ranked, MAX_CAROUSEL_CANDIDATES).map((entry) => entry.candidate);

  return { state: 'carousel', outfits: withDistinctSlideTitles(curated, recommendationFor) };
}
