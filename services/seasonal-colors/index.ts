import { canUseRealApi } from '@/lib/api/api-client';
import { apiSeasonalColorsService } from '@/services/seasonal-colors/api-seasonal-colors-service';
import { mockSeasonalColorsService } from '@/services/seasonal-colors/mock-seasonal-colors-service';
import type { SeasonalColorsService } from '@/services/seasonal-colors/seasonal-colors-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveSeasonalColorsService(): SeasonalColorsService {
  if (!canUseRealApi()) return mockSeasonalColorsService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/seasonal-colors/local-first-seasonal-colors-service').localFirstSeasonalColorsService;
  } catch {
    return apiSeasonalColorsService;
  }
}

export const seasonalColorsService: SeasonalColorsService = resolveSeasonalColorsService();
