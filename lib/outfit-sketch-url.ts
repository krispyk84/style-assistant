// Resolves which sketch image a saved / week-planned outfit should render
// (R4-D fix for the live URL-rewrite bug).
//
// Before this fix, lib/saved-outfits-storage.ts's buildStableSavedSketchUri
// and lib/week-plan-storage.ts's buildStableSketchUri rewrote sketchImageUrl
// to `${apiBaseUrl}/outfits/<requestId>/sketch/<tier>` on EVERY read and
// write whenever apiBaseUrl was set — but the local-first services only run
// when apiBaseUrl IS set, so an outfit generated ON-DEVICE had its local
// file:// sketch replaced with a backend URL for a requestId the backend
// never saw → 404 → "Sketch unavailable".
//
// Precedence here is: a local sketch ALWAYS wins over the backend URL.
// A local sketch is recognised two ways — a stored relative sketchImagePath
// (the on-device generation record), or a sketchImageUrl that already starts
// with file:// (a row saved before sketchImagePath was persisted). Only a
// recommendation with NEITHER gets the backend URL, and only for the legacy
// cloud case (apiBaseUrl set, services not mocked).
//
// Pure except for the injected resolveImageUri: turning a relative storage
// key into a file:// URI needs the device's Documents root, which lives in
// lib/images/local-image-store.ts (expo-file-system, untestable under
// vitest) — so callers pass imageUriFor in, exactly the same seam the
// lib/migration/* functions use for download/save. apiBaseUrl comes from
// appConfig (pure env, mockable in tests like authenticated-image-source).

import { appConfig } from '@/constants/config';
import { extractRelativeImageKey } from '@/lib/images/image-paths';
import type { LookRecommendation, LookTierSlug } from '@/types/look-request';

export type ResolvedSavedSketch = {
  sketchImageUrl: string | null;
  sketchImagePath: string | null | undefined;
};

function buildBackendSketchUrl(requestId: string, tier: LookTierSlug): string | null {
  if (appConfig.useMockServices || !appConfig.apiBaseUrl) {
    return null;
  }

  return `${appConfig.apiBaseUrl}/outfits/${requestId}/sketch/${tier}`;
}

/**
 * (a) Stored local key → resolve it to a live file:// URI. (b) An existing
 * file:// URL is kept as-is, and its key is derived so future reads use
 * the key (a row saved before sketchImagePath was persisted heals itself
 * on read). (c) Otherwise the legacy backend tier-sketch URL, when the
 * backend is configured. (d) Otherwise the stored URL unchanged.
 * NEVER overwrites a local file:// URL with the backend URL.
 */
export function resolveSavedSketchImageUrl(
  recommendation: Pick<LookRecommendation, 'sketchImagePath' | 'sketchImageUrl'>,
  requestId: string,
  tier: LookTierSlug,
  resolveImageUri: (path: string) => string,
): ResolvedSavedSketch {
  // (a) A stored local key wins over everything — including a stale backend
  // URL a previous save wrote over the file:// pointer.
  if (recommendation.sketchImagePath) {
    return {
      sketchImageUrl: resolveImageUri(recommendation.sketchImagePath),
      sketchImagePath: recommendation.sketchImagePath,
    };
  }

  const url = recommendation.sketchImageUrl;

  // (b) A local file:// URL is kept, and the key is derived from it so the
  // row gains a sketchImagePath for future reads. extractRelativeImageKey
  // returns null for a file:// URI outside the images root (e.g. a legacy
  // absolute path from another container) — then the URL is still kept and
  // the path simply stays unset rather than corrupting the row.
  if (url && url.startsWith('file://')) {
    return {
      sketchImageUrl: url,
      sketchImagePath: extractRelativeImageKey(url) ?? recommendation.sketchImagePath,
    };
  }

  // (c) No local sketch: the legacy cloud sketch, when the backend is
  // configured. This is the only case that ever builds a backend URL.
  const backendUrl = buildBackendSketchUrl(requestId, tier);
  if (backendUrl) {
    return { sketchImageUrl: backendUrl, sketchImagePath: recommendation.sketchImagePath };
  }

  // (d) No backend configured (mocked services / local-only build): keep
  // whatever the row already had, even if that is null.
  return { sketchImageUrl: url ?? null, sketchImagePath: recommendation.sketchImagePath };
}
