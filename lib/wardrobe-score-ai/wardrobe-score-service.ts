// On-device port of backend/src/modules/wardrobe-score/wardrobe-score.routes.ts's
// GET /wardrobe/score orchestration, as part of the local-first migration's
// secondary style features phase. No persistence -- the backend recomputes
// fresh on every call too (no DB table for this domain), so this just maps
// the closet, loads the on-device scoring config, and delegates to the
// shared composite-score math.

import { getClosetItems } from '@/lib/db/repositories/closet-items.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { computeWardrobeScore as computeWardrobeScoreShared } from '@/domain/wardrobe-score/composite-score';
import type { ScoringClosetItem, WardrobeScore } from '@/domain/wardrobe-score/wardrobe-score.types';
import { loadScoringConfig } from './scoring-config';
import { scoreTrendRelevanceLocally } from './trend-relevance-service';

export async function computeWardrobeScoreLocally(
  database: AnyVestureDb,
  options: { forceTrendRefresh?: boolean } = {},
): Promise<WardrobeScore> {
  const rawItems = await getClosetItems(database);

  const items: ScoringClosetItem[] = rawItems.map((item) => ({
    id: item.id,
    title: item.title,
    category: item.category,
    subcategory: item.subcategory ?? null,
    brand: item.brand || null,
    primaryColor: item.primaryColor ?? null,
    colorFamily: item.colorFamily ?? null,
    material: item.material ?? null,
    formality: item.formality ?? null,
    silhouette: item.silhouette ?? null,
    pattern: item.pattern ?? null,
    weight: item.weight ?? null,
  }));

  return computeWardrobeScoreShared(
    items,
    loadScoringConfig(),
    { forceTrendRefresh: options.forceTrendRefresh },
    () => scoreTrendRelevanceLocally(),
  );
}
