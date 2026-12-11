import { canUseRealApi } from '@/lib/api/api-client';
import { mockFragrancesService } from '@/services/fragrances/mock-fragrances-service';
import type { FragrancesService } from './fragrances-service';

export type { FragrancesService } from './fragrances-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports expo-sqlite, which
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.
function resolveFragrancesService(): FragrancesService {
  if (!canUseRealApi()) return mockFragrancesService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/fragrances/local-first-fragrances-service').localFirstFragrancesService;
  } catch {
    return mockFragrancesService;
  }
}

export const fragrancesService: FragrancesService = resolveFragrancesService();
