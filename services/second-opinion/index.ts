import { canUseRealApi } from '@/lib/api/api-client';
import { mockSecondOpinionService } from '@/services/second-opinion/mock-second-opinion-service';
import type { SecondOpinionService } from '@/services/second-opinion/second-opinion-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports expo-sqlite, which
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.
function resolveSecondOpinionService(): SecondOpinionService {
  if (!canUseRealApi()) return mockSecondOpinionService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/second-opinion/local-first-second-opinion-service').localFirstSecondOpinionService;
  } catch {
    return mockSecondOpinionService;
  }
}

export const secondOpinionService: SecondOpinionService = resolveSecondOpinionService();
