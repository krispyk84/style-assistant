import { canUseRealApi } from '@/lib/api/api-client';
import type { GenerationArchitecture } from '@/lib/build-info';
import { apiOutfitsService } from '@/services/outfits/api-outfits-service';
import { mockOutfitsService } from '@/services/outfits/mock-outfits-service';
import type { OutfitsService } from '@/services/outfits/outfits-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.

// Which generation architecture this build actually resolved to at module
// load (Project Swiss, Phase 02 — Build Information). Mirrors
// resolveOutfitsService() below: 'local-first' when the on-device module
// loads, 'backend' when it falls back to the API service, 'mock' when no
// real backend is configured at all.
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
    generationArchitecture = 'backend';
    return apiOutfitsService;
  }
}

export const outfitsService: OutfitsService = resolveOutfitsService();
