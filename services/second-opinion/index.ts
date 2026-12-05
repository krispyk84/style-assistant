import { canUseRealApi } from '@/lib/api/api-client';
import { apiSecondOpinionService } from '@/services/second-opinion/api-second-opinion-service';
import { mockSecondOpinionService } from '@/services/second-opinion/mock-second-opinion-service';
import type { SecondOpinionService } from '@/services/second-opinion/second-opinion-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveSecondOpinionService(): SecondOpinionService {
  if (!canUseRealApi()) return mockSecondOpinionService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/second-opinion/local-first-second-opinion-service').localFirstSecondOpinionService;
  } catch {
    return apiSecondOpinionService;
  }
}

export const secondOpinionService: SecondOpinionService = resolveSecondOpinionService();
