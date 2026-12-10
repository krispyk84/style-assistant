import { canUseRealApi } from '@/lib/api/api-client';
import { apiSelfieReviewService } from '@/services/selfie-review/api-selfie-review-service';
import { mockSelfieReviewService } from '@/services/selfie-review/mock-selfie-review-service';
import type { SelfieReviewService } from '@/services/selfie-review/selfie-review-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveSelfieReviewService(): SelfieReviewService {
  if (!canUseRealApi()) return mockSelfieReviewService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/selfie-review/local-first-selfie-review-service').localFirstSelfieReviewService;
  } catch {
    return apiSelfieReviewService;
  }
}

export const selfieReviewService: SelfieReviewService = resolveSelfieReviewService();
