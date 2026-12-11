export type { WardrobeScore, TrendItemAnnotation, EssentialsCoverageScore, VersatilityFunctionalityScore, TrendRelevanceScore } from './wardrobe-score.types';

type WardrobeScoreService = typeof import('./local-first-wardrobe-score-service').localFirstWardrobeScoreService;

// Backend removed (no server-side code) -- local-first is the only real
// implementation now; there was never a mock variant for this domain. The
// require() stays runtime-only (never a top-level import): the
// local-first module transitively imports expo-sqlite, which vitest's
// transform cannot parse, so any test that imports this module unmocked
// needs the catch below to resolve to something vitest CAN load -- a
// stub that throws clearly if actually called, never reached in the real
// app (the require() always succeeds there).
const unavailableWardrobeScoreService: WardrobeScoreService = {
  getScore: () => Promise.reject(new Error('Wardrobe score is unavailable in this environment.')),
  invalidateTrendCache: () => Promise.reject(new Error('Wardrobe score is unavailable in this environment.')),
};

function resolveWardrobeScoreService(): WardrobeScoreService {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./local-first-wardrobe-score-service').localFirstWardrobeScoreService;
  } catch {
    return unavailableWardrobeScoreService;
  }
}

export const wardrobeScoreService: WardrobeScoreService = resolveWardrobeScoreService();
