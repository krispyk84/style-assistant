// Thumbnail-first image resolution for closet items (Corrective Pass,
// Phase 2 — memory item). The grid, search rows and Home carousel render
// the 400px thumbnail when one is stored or derivable, and fall back to
// the full-resolution image otherwise — never a blank tile for an item
// whose thumbnail simply doesn't exist yet (picker temp URIs, rows saved
// before thumbnails were persisted with an underivable path). Pure, no
// React Native imports, so it stays directly unit-testable.

import type { ClosetItem } from '@/types/closet';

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
