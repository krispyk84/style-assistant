import { canUseRealApi } from '@/lib/api/api-client';
import { mockSeasonalColorsService } from '@/services/seasonal-colors/mock-seasonal-colors-service';
import type { SeasonalColorsService } from '@/services/seasonal-colors/seasonal-colors-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports expo-sqlite, which
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.
function resolveSeasonalColorsService(): SeasonalColorsService {
  if (!canUseRealApi()) return mockSeasonalColorsService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/seasonal-colors/local-first-seasonal-colors-service').localFirstSeasonalColorsService;
  } catch {
    return mockSeasonalColorsService;
  }
}

export const seasonalColorsService: SeasonalColorsService = resolveSeasonalColorsService();
