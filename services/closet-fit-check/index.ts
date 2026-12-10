import { canUseRealApi } from '@/lib/api/api-client';
import { apiClosetFitCheckService } from './api-closet-fit-check-service';
import { mockClosetFitCheckService } from './mock-closet-fit-check-service';
import type { ClosetFitCheckService } from './closet-fit-check-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveClosetFitCheckService(): ClosetFitCheckService {
  if (!canUseRealApi()) return mockClosetFitCheckService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./local-first-closet-fit-check-service').localFirstClosetFitCheckService;
  } catch {
    return apiClosetFitCheckService;
  }
}

export const closetFitCheckService: ClosetFitCheckService = resolveClosetFitCheckService();
