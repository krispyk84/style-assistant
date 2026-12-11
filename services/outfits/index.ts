import { canUseRealApi } from '@/lib/api/api-client';
import type { GenerationArchitecture } from '@/lib/build-info';
import { mockOutfitsService } from '@/services/outfits/mock-outfits-service';
import type { OutfitsService } from '@/services/outfits/outfits-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports expo-sqlite, which
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.

// Which generation architecture this build actually resolved to at module
// load (Project Swiss, Phase 02 — Build Information). Mirrors
// resolveOutfitsService() below: 'local-first' when the on-device module
// loads, 'mock' otherwise (there is no 'backend' architecture anymore).
export let generationArchitecture: GenerationArchitecture = 'mock';

function resolveOutfitsService(): OutfitsService {
  if (!canUseRealApi()) {
    generationArchitecture = 'mock';
    return mockOutfitsService;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const service = require('@/services/outfits/local-first-outfits-service').localFirstOutfitsService;
    generationArchitecture = 'local-first';
    return service;
  } catch {
    generationArchitecture = 'mock';
    return mockOutfitsService;
  }
}

export const outfitsService: OutfitsService = resolveOutfitsService();
