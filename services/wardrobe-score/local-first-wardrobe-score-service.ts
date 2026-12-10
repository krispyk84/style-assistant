import { db } from '@/lib/db/client';
import { computeWardrobeScoreLocally } from '@/lib/wardrobe-score-ai/wardrobe-score-service';
import type { WardrobeScore } from './wardrobe-score.types';

export const localFirstWardrobeScoreService = {
  async getScore(force = false): Promise<WardrobeScore> {
    return computeWardrobeScoreLocally(db, { forceTrendRefresh: force });
  },

  async invalidateTrendCache(): Promise<void> {
    // No-op on-device: trend relevance is always the "no style guide"
    // fallback here (see trend-relevance-service.ts), so there is no
    // cache to invalidate.
  },
};
