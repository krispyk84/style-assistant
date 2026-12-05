import { canUseRealApi } from '@/lib/api/api-client';
import { apiFragrancesService } from '@/services/fragrances/api-fragrances-service';
import { mockFragrancesService } from '@/services/fragrances/mock-fragrances-service';
import type { FragrancesService } from './fragrances-service';

export type { FragrancesService } from './fragrances-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveFragrancesService(): FragrancesService {
  if (!canUseRealApi()) return mockFragrancesService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/fragrances/local-first-fragrances-service').localFirstFragrancesService;
  } catch {
    return apiFragrancesService;
  }
}

export const fragrancesService: FragrancesService = resolveFragrancesService();
