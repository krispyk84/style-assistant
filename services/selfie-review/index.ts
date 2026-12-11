import { canUseRealApi } from '@/lib/api/api-client';
import { mockSelfieReviewService } from '@/services/selfie-review/mock-selfie-review-service';
import type { SelfieReviewService } from '@/services/selfie-review/selfie-review-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports expo-sqlite, which
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.
function resolveSelfieReviewService(): SelfieReviewService {
  if (!canUseRealApi()) return mockSelfieReviewService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/selfie-review/local-first-selfie-review-service').localFirstSelfieReviewService;
  } catch {
    return mockSelfieReviewService;
  }
}

export const selfieReviewService: SelfieReviewService = resolveSelfieReviewService();
