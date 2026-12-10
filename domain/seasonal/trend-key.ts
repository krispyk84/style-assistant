// Pulled out of backend/src/modules/seasonal-trends/trend-sketch.repository.ts
// during the local-first migration (Phase 1) — this one-line normalization
// function and this trivial type were the ONLY reason
// seasonal-trend-guidance.ts (and everything that calls it:
// closet-outfits.prompts.ts, outfits.prompts.ts, trips.prompts.ts) had a
// real, executed dependency on a Prisma-backed repository. Both the backend
// repository (for DB key generation) and this domain module (for feedback
// map lookups) now import the single shared definition from here.

export function normalizeTrendKey(name: string): string {
  return name.trim().toLowerCase();
}

export type TrendFeedbackValue = 'up' | 'down';
