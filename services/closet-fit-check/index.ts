import { canUseRealApi } from '@/lib/api/api-client';
import { mockClosetFitCheckService } from './mock-closet-fit-check-service';
import type { ClosetFitCheckService } from './closet-fit-check-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): local-first-closet-fit-check-service.ts transitively imports
// expo-sqlite, which vitest's transform cannot parse, so any test that
// imports this module unmocked needs the catch below to resolve to
// something vitest CAN load -- the mock service, which has zero native
// dependencies. In the real app this require() always succeeds and the
// catch is never reached.
function resolveClosetFitCheckService(): ClosetFitCheckService {
  if (!canUseRealApi()) return mockClosetFitCheckService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./local-first-closet-fit-check-service').localFirstClosetFitCheckService;
  } catch {
    return mockClosetFitCheckService;
  }
}

export const closetFitCheckService: ClosetFitCheckService = resolveClosetFitCheckService();
