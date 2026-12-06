import { canUseRealApi } from '@/lib/api/api-client';
import { apiSeasonalTrendsService } from '@/services/seasonal-trends/api-seasonal-trends-service';
import { mockSeasonalTrendsService } from '@/services/seasonal-trends/mock-seasonal-trends-service';
import type { SeasonalTrendsService } from '@/services/seasonal-trends/seasonal-trends-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveSeasonalTrendsService(): SeasonalTrendsService {
  if (!canUseRealApi()) return mockSeasonalTrendsService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/seasonal-trends/local-first-seasonal-trends-service').localFirstSeasonalTrendsService;
  } catch {
    return apiSeasonalTrendsService;
  }
}

export const seasonalTrendsService: SeasonalTrendsService = resolveSeasonalTrendsService();
