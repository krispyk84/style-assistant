import { canUseRealApi } from '@/lib/api/api-client';
import { mockClosetService } from '@/services/closet/mock-closet-service';
import type { ClosetService } from '@/services/closet/closet-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports expo-sqlite, which
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.
function resolveClosetService(): ClosetService {
  if (!canUseRealApi()) return mockClosetService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/closet/local-first-closet-service').localFirstClosetService;
  } catch {
    return mockClosetService;
  }
}

export const closetService: ClosetService = resolveClosetService();
