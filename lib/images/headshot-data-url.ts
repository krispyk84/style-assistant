// Shared identity-reference resolution for outfit sketch generation.
//
// The user's saved profile headshot is stored as a relative storage key
// (lib/db/schema.ts's *ImagePath columns) — or, for a freshly-picked photo
// not yet persisted, already as a data: URI. Every outfit-sketch workflow
// (closet-outfit, tier, trip-day) needs the same resolution: null when no
// headshot is saved, passthrough for a data: URI, otherwise read the local
// file to a data: URI via localImageToDataUrl(imageUriFor(...)).
//
// R5 dedup: this was written out separately in three places
// (lib/closet-ai/closet-outfit-sketch-service.ts,
// lib/outfits-ai/outfits-generation-service.ts,
// services/trip-outfits/local-first-trip-outfits-service.ts). One shared
// helper now governs it — a fix here reaches all three sketch workflows,
// and a regression here breaks all three, so it is unit-tested (the two
// dependencies are mocked at the module boundary; expo-file-system itself
// is never loaded under vitest, per this codebase's convention).

import { localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { imageUriFor } from './local-image-store';

/** Resolves a saved profile headshot to a data: URI for an OpenAI image call, or null when none is saved. */
export function resolveHeadshotDataUrl(headshotImagePath: string | null | undefined): string | null {
  if (!headshotImagePath) return null;
  return headshotImagePath.startsWith('data:')
    ? headshotImagePath
    : localImageToDataUrl(imageUriFor(headshotImagePath));
}
