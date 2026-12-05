// Local-first migration: the pure composite-math half of this module now
// lives in domain/wardrobe-score/composite-score.ts, shared with the
// on-device port. This file keeps the exact backend call shape
// (computeWardrobeScore(items, options)) that wardrobe-score.routes.ts
// already uses, wiring in this platform's config loader and trend-
// relevance AI call.

import { loadScoringConfig } from './scoring-config.js';
import { trendRelevanceService } from './trend-relevance.service.js';
import { computeWardrobeScore as computeWardrobeScoreShared } from '@vesture/domain/wardrobe-score/composite-score.js';
import type { ScoringClosetItem, WardrobeScore } from './wardrobe-score.types.js';

export type ComputeScoreOptions = {
  supabaseUserId: string;
  forceTrendRefresh?: boolean;
};

export async function computeWardrobeScore(
  items: ScoringClosetItem[],
  options: ComputeScoreOptions,
): Promise<WardrobeScore> {
  return computeWardrobeScoreShared(
    items,
    loadScoringConfig(),
    { forceTrendRefresh: options.forceTrendRefresh },
    (evalItems, force) => trendRelevanceService.scoreTrendRelevance(evalItems, options.supabaseUserId, force),
  );
}
