import { canUseRealApi } from '@/lib/api/api-client';
import { apiOutfitsService } from '@/services/outfits/api-outfits-service';
import { mockOutfitsService } from '@/services/outfits/mock-outfits-service';
import type { OutfitsService } from '@/services/outfits/outfits-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveOutfitsService(): OutfitsService {
  if (!canUseRealApi()) return mockOutfitsService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/outfits/local-first-outfits-service').localFirstOutfitsService;
  } catch {
    return apiOutfitsService;
  }
}

export const outfitsService: OutfitsService = resolveOutfitsService();
