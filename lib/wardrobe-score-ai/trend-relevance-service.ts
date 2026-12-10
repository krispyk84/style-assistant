// On-device stand-in for backend/src/modules/wardrobe-score/trend-relevance.service.ts.
//
// That service's entire AI call is gated behind a real style-guide lookup
// (styleGuideService.retrieveGuidance) -- a backend-only RAG feature with
// no on-device data source, matching every other domain in this migration
// that stubs style-guide context to undefined. The backend service's own
// `guidance.promptContext` check means it ALREADY falls back gracefully
// whenever no style guide content is available -- on-device, that's
// always the case, so this always takes that exact same fallback path.
// There is no unreachable AI-call branch to port: writing one here would
// be dead code with no way to ever exercise it.

import type { TrendRelevanceScore } from '@/domain/wardrobe-score/wardrobe-score.types';

export async function scoreTrendRelevanceLocally(): Promise<TrendRelevanceScore> {
  return {
    score: null,
    hasFallback: true,
    fallbackReason: 'Upload a style guide to enable trend relevance scoring.',
    annotations: [],
    onTrendCount: 0,
    neutralCount: 0,
    datedCount: 0,
    gapCallouts: [],
    strengthHighlights: [],
  };
}
