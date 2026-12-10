// Phase 1 of the local-first migration (docs/architecture/local-first-migration-assessment.md):
// this module's real implementation now lives in domain/seasonal/seasonal-trend-guidance.ts.
// Its only previous real dependency (trendSketchRepository.normalizeTrendKey,
// a one-line pure function that happened to live on a Prisma-backed
// repository object) was extracted to domain/seasonal/trend-key.ts, which is
// what actually unblocked this move -- everything that calls
// buildSeasonalTrendGuidance (closet-outfits/outfits/trips.prompts.ts) has
// moved alongside it. This file is kept as a re-export shim so every
// existing backend import path (and every existing test) keeps working
// unchanged.
export * from '@vesture/domain/seasonal/seasonal-trend-guidance.js';
