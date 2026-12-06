import { canUseRealApi } from '@/lib/api/api-client';
import { apiHaircutService } from '@/services/haircut/api-haircut-service';
import { mockHaircutService } from '@/services/haircut/mock-haircut-service';
import type { HaircutService } from '@/services/haircut/haircut-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveHaircutService(): HaircutService {
  if (!canUseRealApi()) return mockHaircutService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/haircut/local-first-haircut-service').localFirstHaircutService;
  } catch {
    return apiHaircutService;
  }
}

export const haircutService: HaircutService = resolveHaircutService();
