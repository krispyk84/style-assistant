import { canUseRealApi } from '@/lib/api/api-client';
import { apiCompatibilityService } from '@/services/compatibility/api-compatibility-service';
import { mockCompatibilityService } from '@/services/compatibility/mock-compatibility-service';
import type { CompatibilityService } from '@/services/compatibility/compatibility-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveCompatibilityService(): CompatibilityService {
  if (!canUseRealApi()) return mockCompatibilityService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/compatibility/local-first-compatibility-service').localFirstCompatibilityService;
  } catch {
    return apiCompatibilityService;
  }
}

export const compatibilityService: CompatibilityService = resolveCompatibilityService();
