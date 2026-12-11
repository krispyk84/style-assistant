import { canUseRealApi } from '@/lib/api/api-client';
import { mockProfileService } from '@/services/profile/mock-profile-service';
import type { ProfileService } from '@/services/profile/profile-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports expo-sqlite, which
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.
function resolveProfileService(): ProfileService {
  if (!canUseRealApi()) return mockProfileService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/profile/local-first-profile-service').localFirstProfileService;
  } catch {
    return mockProfileService;
  }
}

export const profileService: ProfileService = resolveProfileService();
