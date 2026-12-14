import { GENERATION_DEFAULT_LOOK_COUNT } from '@/lib/generation-commitment';
import type { LookTierSlug } from '@/types/look-request';

export function buildGenerateOutfitsHref(
  formality: LookTierSlug,
  additionalDetails?: string,
  count: 1 | 3 | 5 = GENERATION_DEFAULT_LOOK_COUNT,
  collectionId?: string | null,
) {
  return {
    pathname: '/generate-outfits' as const,
    params: {
      formality,
      additionalDetails: additionalDetails?.trim() || undefined,
      count: String(count),
      collectionId: collectionId ?? undefined,
    },
  };
}
