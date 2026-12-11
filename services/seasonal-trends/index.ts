import { canUseRealApi } from '@/lib/api/api-client';
import { mockSeasonalTrendsService } from '@/services/seasonal-trends/mock-seasonal-trends-service';
import type { SeasonalTrendsService } from '@/services/seasonal-trends/seasonal-trends-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports expo-sqlite, which
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.
function resolveSeasonalTrendsService(): SeasonalTrendsService {
  if (!canUseRealApi()) return mockSeasonalTrendsService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/seasonal-trends/local-first-seasonal-trends-service').localFirstSeasonalTrendsService;
  } catch {
    return mockSeasonalTrendsService;
  }
}

export const seasonalTrendsService: SeasonalTrendsService = resolveSeasonalTrendsService();
