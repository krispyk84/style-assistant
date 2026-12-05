import { canUseRealApi } from '@/lib/api/api-client';
import { apiProfileService } from '@/services/profile/api-profile-service';
import { mockProfileService } from '@/services/profile/mock-profile-service';
import type { ProfileService } from '@/services/profile/profile-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveProfileService(): ProfileService {
  if (!canUseRealApi()) return mockProfileService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/profile/local-first-profile-service').localFirstProfileService;
  } catch {
    return apiProfileService;
  }
}

export const profileService: ProfileService = resolveProfileService();
