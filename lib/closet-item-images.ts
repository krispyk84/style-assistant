// Thumbnail-first image resolution for closet items (Corrective Pass,
// Phase 2 — memory item). The grid, search rows and Home carousel render
// the 400px thumbnail when one is stored or derivable, and fall back to
// the full-resolution image otherwise — never a blank tile for an item
// whose thumbnail simply doesn't exist yet (picker temp URIs, rows saved
// before thumbnails were persisted with an underivable path). Pure, no
// React Native imports, so it stays directly unit-testable.

import type { ClosetItem } from '@/types/closet';

/**
 * Appends a cache-busting query param to a display-only image URL, keyed
 * by the item's updatedAt. A regenerated sketch overwrites the SAME
 * storage path in place (lib/images/local-image-store.ts's
 * buildImageStorageKey is deterministic per item id -- there's no unique
 * suffix per generation), so the resolved file:// URI is byte-identical
 * before and after a regeneration. expo-image (like every major image
 * loader) keys its cache on the URI string, so without this the grid tile
 * and detail view would keep showing a stale cached bitmap after
 * generating a new sketch until the app restarts -- a real reported bug.
 * Only ever call this where a uri is about to be handed to an <Image>;
 * never on a value that will be read back as a real file path (updateItem,
 * localImageToDataUrl, pathFromUri all need the clean, un-suffixed uri).
 */
export function withCacheBust(uri: string | null, version: string | undefined): string | null {
  if (!uri) return uri;
  if (!version) return uri;
  return `${uri}${uri.includes('?') ? '&' : '?'}v=${encodeURIComponent(version)}`;
}

/** The sketch's thumbnail when one exists, else the full-resolution sketch. */
export function sketchImageUrlForTile(item: Pick<ClosetItem, 'sketchImageThumbnailUrl' | 'sketchImageUrl'>): string | null {
  return item.sketchImageThumbnailUrl ?? item.sketchImageUrl ?? null;
}

/** The uploaded photo's thumbnail when one exists, else the full-resolution photo. */
export function uploadedImageUrlForTile(item: Pick<ClosetItem, 'uploadedImageThumbnailUrl' | 'uploadedImageUrl'>): string | null {
  return item.uploadedImageThumbnailUrl ?? item.uploadedImageUrl ?? null;
}

/**
 * The single best image for a one-image surface (search row, Home carousel):
 * the sketch thumbnail first, then the full sketch, then the uploaded
 * thumbnail, then the full uploaded photo — the same preference order the
 * grid tile's first page uses.
 */
export function primaryImageUrlForTile(item: ClosetItem): string | null {
  return sketchImageUrlForTile(item) ?? uploadedImageUrlForTile(item);
}
