import { wardrobeScoreService as apiWardrobeScoreService } from './api-wardrobe-score-service';

export type { WardrobeScore, TrendItemAnnotation, EssentialsCoverageScore, VersatilityFunctionalityScore, TrendRelevanceScore } from './wardrobe-score.types';

type WardrobeScoreService = typeof apiWardrobeScoreService;

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import. No mock variant exists for this domain (never
// did), so the fallback is the api implementation directly.
function resolveWardrobeScoreService(): WardrobeScoreService {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./local-first-wardrobe-score-service').localFirstWardrobeScoreService;
  } catch {
    return apiWardrobeScoreService;
  }
}

export const wardrobeScoreService: WardrobeScoreService = resolveWardrobeScoreService();
