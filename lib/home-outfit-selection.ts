// Home screen outfit selection — Vesture Editorial Redesign. Resolves what
// the Home hero actually shows, in priority order:
//   1. Today's week-plan entry, if one exists.
//   2. Otherwise, the best-matching SAVED outfit (favourite) for today --
//      ranked by workday-appropriate formality (Mon-Fri leans business/
//      smart-casual; no user-configurable "work days" setting exists yet,
//      so this is a fixed default, not a per-user preference) and, where
//      available, how closely the outfit's weather-at-save-time matches
//      today's actual weather.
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

import { db } from '@/lib/db/client';
import { getWeekPlanItemByDayKey, type WeekPlanItemRow } from '@/lib/db/repositories/week-plan-items.repository';
import { buildTierHref } from '@/lib/look-route';
import { loadSavedOutfits } from '@/lib/saved-outfits-storage';
import { loadSavedClosetOutfits } from '@/lib/closet-outfit-storage';
import { getLocalDayKey } from '@/lib/week-plan-storage';
import { isWeekdayToday, formalityScore, weatherScore } from '@/lib/home-outfit-scoring';
import type { SavedOutfit } from '@/types/style';
import type { SavedClosetOutfit } from '@/lib/closet-outfit-storage';
import type { LookTierSlug } from '@/types/look-request';
import type { ClosetGeneratedOutfit } from '@/types/api';
import type { WeatherContext } from '@/types/weather';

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
};

export type HomeOutfitSelection =
  | { state: 'planned'; outfit: HomeOutfitCandidate }
  | { state: 'carousel'; outfits: HomeOutfitCandidate[] }
  | { state: 'placeholder' };

const MAX_CAROUSEL_CANDIDATES = 5;

function fromSavedOutfit(saved: SavedOutfit): HomeOutfitCandidate {
  return {
    id: saved.id,
    title: saved.recommendation.title,
    subtitle: saved.recommendation.whyItWorks,
    tier: saved.recommendation.tier,
    sketchStatus: saved.recommendation.sketchStatus ?? 'ready',
    sketchImageUrl: saved.recommendation.sketchImageUrl ?? null,
    source: 'create-a-look',
    detailHref: buildTierHref(saved.recommendation.tier, saved.requestId, saved.input, saved.recommendation),
  };
}

function fromSavedClosetOutfit(saved: SavedClosetOutfit): HomeOutfitCandidate {
  return {
    id: saved.id,
    title: saved.outfit.title,
    subtitle: saved.outfit.whyItWorks,
    tier: saved.formality,
    sketchStatus: saved.outfit.sketchStatus,
    sketchImageUrl: saved.outfit.sketchImageUrl,
    source: 'closet-only',
    detailHref: null,
  };
}

function plannedRowToCandidate(row: WeekPlanItemRow): HomeOutfitCandidate | null {
  if (row.source === 'create-a-look') {
    const recommendation = row.recommendation as unknown as SavedOutfit['recommendation'];
    const input = row.input as unknown as SavedOutfit['input'];
    return {
      id: row.id,
      title: recommendation.title,
      subtitle: recommendation.whyItWorks,
      tier: recommendation.tier,
      sketchStatus: recommendation.sketchStatus ?? 'ready',
      sketchImageUrl: recommendation.sketchImageUrl ?? null,
      source: 'create-a-look',
      detailHref: buildTierHref(recommendation.tier, row.requestId, input, recommendation),
    };
  }
  if (row.source === 'closet-only') {
    const recommendation = row.recommendation as unknown as ClosetGeneratedOutfit;
    const input = row.input as unknown as { formality: LookTierSlug };
    return {
      id: row.id,
      title: recommendation.title,
      subtitle: recommendation.whyItWorks,
      tier: input.formality,
      sketchStatus: recommendation.sketchStatus,
      sketchImageUrl: recommendation.sketchImageUrl,
      source: 'closet-only',
      detailHref: null,
    };
  }
  return null;
}

export async function resolveTodaysHomeOutfit(currentWeather: WeatherContext | null): Promise<HomeOutfitSelection> {
  const todayDayKey = getLocalDayKey(new Date());
  const plannedRow = await getWeekPlanItemByDayKey(todayDayKey, db);
  if (plannedRow) {
    const outfit = plannedRowToCandidate(plannedRow);
    if (outfit) return { state: 'planned', outfit };
  }

  const [savedOutfits, savedClosetOutfits] = await Promise.all([loadSavedOutfits(), loadSavedClosetOutfits()]);
  if (savedOutfits.length === 0 && savedClosetOutfits.length === 0) {
    return { state: 'placeholder' };
  }

  const weatherBySavedOutfitId = new Map(savedOutfits.map((saved) => [saved.id, saved.input.weatherContext ?? null]));
  const isWorkday = isWeekdayToday();

  const ranked = [...savedOutfits.map(fromSavedOutfit), ...savedClosetOutfits.map(fromSavedClosetOutfit)]
    .map((candidate) => {
      // A ready sketch always outranks a pending/failed one, regardless of
      // how well it otherwise matches -- a broken image is never worth
      // surfacing over a complete one just because it scored higher.
      const readyBonus = candidate.sketchStatus === 'ready' ? 1000 : 0;
      const score =
        readyBonus +
        formalityScore(candidate.tier, isWorkday) * 2 +
        weatherScore(weatherBySavedOutfitId.get(candidate.id) ?? null, currentWeather);
      return { candidate, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((ranked_) => ranked_.candidate);

  return { state: 'carousel', outfits: ranked.slice(0, MAX_CAROUSEL_CANDIDATES) };
}
