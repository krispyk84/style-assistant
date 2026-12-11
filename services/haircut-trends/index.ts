import { canUseRealApi } from '@/lib/api/api-client';
import { mockHaircutTrendsService } from '@/services/haircut-trends/mock-haircut-trends-service';
import type { HaircutTrendsService } from '@/services/haircut-trends/haircut-trends-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports expo-sqlite, which
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.
function resolveHaircutTrendsService(): HaircutTrendsService {
  if (!canUseRealApi()) return mockHaircutTrendsService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/haircut-trends/local-first-haircut-trends-service').localFirstHaircutTrendsService;
  } catch {
    return mockHaircutTrendsService;
  }
}

export const haircutTrendsService: HaircutTrendsService = resolveHaircutTrendsService();
