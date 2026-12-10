import { canUseRealApi } from '@/lib/api/api-client';
import { apiClosetService } from '@/services/closet/api-closet-service';
import { mockClosetService } from '@/services/closet/mock-closet-service';
import type { ClosetService } from '@/services/closet/closet-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveClosetService(): ClosetService {
  if (!canUseRealApi()) return mockClosetService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/closet/local-first-closet-service').localFirstClosetService;
  } catch {
    return apiClosetService;
  }
}

export const closetService: ClosetService = resolveClosetService();
