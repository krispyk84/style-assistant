// Shared downloadImage/saveImage dependency implementations for the
// migration functions in this directory -- extracted once both
// migrate-closet-items.ts's caller (useMigrateCloset.ts) and the
// closet-outfit favourites/week-plan migrations needed the exact same
// fetch-then-save-locally logic.

import { saveImage, imageUriFor } from '@/lib/images/local-image-store';
import type { DownloadAuthenticatedImage, DownloadImage, SaveImage } from './migrate-closet-items';

export const downloadImage: DownloadImage = async (url) => {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const arrayBuffer = await response.arrayBuffer();
    const mimeType = response.headers.get('content-type') ?? 'image/jpeg';
    return { bytes: new Uint8Array(arrayBuffer), mimeType };
  } catch {
    return null;
  }
};

/**
 * Authenticated download for a URL on our own backend (the tier-sketch
 * route requires the sketch owner's session Bearer token). Unlike the
 * plain downloadImage — which collapses every failure to null — this one
 * discriminates: a 404 means the backend has no sketch for that
 * request/tier (unrecoverable), while any other non-OK status or network
 * error is transient (the migration leaves the row untouched to retry
 * later). See lib/migration/migrate-saved-outfit-sketches.ts.
 */
export const downloadAuthenticatedImage: DownloadAuthenticatedImage = async (url, token) => {
  try {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'failed', reason: `backend answered HTTP ${response.status}` };
    const arrayBuffer = await response.arrayBuffer();
    const mimeType = response.headers.get('content-type') ?? 'image/jpeg';
    return { status: 'ok', bytes: new Uint8Array(arrayBuffer), mimeType };
  } catch (error) {
    return { status: 'failed', reason: error instanceof Error ? error.message : String(error) };
  }
};

export const saveImageDep: SaveImage = async (category, id, bytes, mimeType) => {
  const saved = await saveImage(category, id, bytes, mimeType);
  return { imagePath: saved.imagePath, thumbnailPath: saved.thumbnailPath };
};

export const resolveImageUri = imageUriFor;
