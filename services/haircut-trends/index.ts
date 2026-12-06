import { canUseRealApi } from '@/lib/api/api-client';
import { apiHaircutTrendsService } from '@/services/haircut-trends/api-haircut-trends-service';
import { mockHaircutTrendsService } from '@/services/haircut-trends/mock-haircut-trends-service';
import type { HaircutTrendsService } from '@/services/haircut-trends/haircut-trends-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveHaircutTrendsService(): HaircutTrendsService {
  if (!canUseRealApi()) return mockHaircutTrendsService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/haircut-trends/local-first-haircut-trends-service').localFirstHaircutTrendsService;
  } catch {
    return apiHaircutTrendsService;
  }
}

export const haircutTrendsService: HaircutTrendsService = resolveHaircutTrendsService();
