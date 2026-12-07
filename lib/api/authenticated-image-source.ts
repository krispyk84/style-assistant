import { appConfig } from '@/constants/config';
import { getApiAuthToken } from '@/lib/api/api-client';

/**
 * Phase 01B companion to the sketch endpoint's new auth requirement:
 * GET /outfits/:id/sketch/:tier now requires a Bearer <redacted> (see
 * backend/src/modules/outfits/outfits.routes.ts), but the app renders
 * sketches through expo-image, which never goes through ApiClient — so the
 * token has to ride on the image source itself (expo-image supports
 * per-request `headers` on the source object).
 *
 * Only backend-hosted URLs get the header: the token is attached when the
 * URI starts with our own apiBaseUrl, never for local file:// URIs,
 * third-party media, or Supabase storage URLs. When there is no session
 * token (signed out) the bare URI is returned unchanged and the backend
 * answers 401, which the caller's fallback UI already handles.
 *
 * Known limitation: the token is read at render time. If the session token
 * refreshes while a sketch is already mounted, the mounted image keeps the
 * old header until the next mount/navigation re-renders it; a stale token
 * surfaces as the panel's existing "unavailable" fallback, not a crash.
 */
export function buildAuthenticatedImageSource(uri: string): {
  uri: string;
  headers?: Record<string, string>;
} {
  const baseUrl = appConfig.apiBaseUrl;
  if (!baseUrl || !uri.startsWith(baseUrl)) {
    return { uri };
  }

  const token = getApiAuthToken();
  if (!token) {
    return { uri };
  }

  return { uri, headers: { Authorization: `Bearer ${token}` } };
}
