import { canUseRealApi } from '@/lib/api/api-client';
import { mockHaircutService } from '@/services/haircut/mock-haircut-service';
import type { HaircutService } from '@/services/haircut/haircut-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports expo-sqlite, which
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.
function resolveHaircutService(): HaircutService {
  if (!canUseRealApi()) return mockHaircutService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/haircut/local-first-haircut-service').localFirstHaircutService;
  } catch {
    return mockHaircutService;
  }
}

export const haircutService: HaircutService = resolveHaircutService();
