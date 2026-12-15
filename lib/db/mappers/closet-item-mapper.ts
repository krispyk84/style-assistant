// Maps between a local closetItems row (lib/db/schema.ts) and the app's
// existing frontend ClosetItem type (types/closet.ts) -- so every existing
// rendering component (<Image source={{ uri: item.uploadedImageUrl }}>,
// etc.) keeps working unchanged. A local image path is resolved to an
// absolute file:// URI via lib/images/local-image-store.ts's imageUriFor,
// which React Native's <Image> already supports natively, same as an
// https:// URL.

import { imageUriFor } from '@/lib/images/local-image-store';
import { thumbnailPathForImagePath } from '@/lib/images/image-paths';
import type { ClosetItem } from '@/types/closet';
import type { ClosetItemRow } from '../repositories/closet-items.repository';

/**
 * Resolves one image's thumbnail URL: the persisted *ImageThumbnailPath
 * column when set, else the companion key derived from the image path
 * (rows saved before thumbnails were persisted — the file was already
 * generated alongside the original by saveImage/finishSave). Null when
 * neither exists, so renderers fall back to the full-resolution URL.
 */
function thumbnailUrlFor(storedThumbnailPath: string | null | undefined, imagePath: string | null | undefined): string | null {
  const thumbnailPath = storedThumbnailPath ?? thumbnailPathForImagePath(imagePath);
  return thumbnailPath ? imageUriFor(thumbnailPath) : null;
}

export function toFrontendClosetItem(row: ClosetItemRow): ClosetItem {
  return {
    id: row.id,
    title: row.title,
    brand: row.brand,
    size: row.size,
    category: row.category,
    uploadedImageUrl: row.uploadedImagePath ? imageUriFor(row.uploadedImagePath) : null,
    sketchImageUrl: row.sketchImagePath ? imageUriFor(row.sketchImagePath) : null,
    uploadedImageThumbnailUrl: thumbnailUrlFor(row.uploadedImageThumbnailPath, row.uploadedImagePath),
    sketchImageThumbnailUrl: thumbnailUrlFor(row.sketchImageThumbnailPath, row.sketchImagePath),
    sketchStatus: row.sketchStatus as ClosetItem['sketchStatus'],
    savedAt: row.savedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    subcategory: row.subcategory,
    primaryColor: row.primaryColor,
    colorFamily: row.colorFamily as ClosetItem['colorFamily'],
    material: row.material,
    formality: row.formality,
    silhouette: row.silhouette as ClosetItem['silhouette'],
    season: row.season,
    weight: row.weight,
    pattern: row.pattern,
    notes: row.notes,
    fitStatus: row.fitStatus as ClosetItem['fitStatus'],
    lensShape: row.lensShape as ClosetItem['lensShape'],
    frameColor: row.frameColor as ClosetItem['frameColor'],
    length: row.length as ClosetItem['length'],
    structuredSubtype: row.structuredSubtype as ClosetItem['structuredSubtype'],
    layeringRole: row.layeringRole as ClosetItem['layeringRole'],
    closure: row.closure as ClosetItem['closure'],
    collar: row.collar as ClosetItem['collar'],
    anchorCount: row.timesAnchored,
    matchCount: row.matchCount,
    wearsSinceClean: row.wearsSinceClean,
    lastWornAt: row.lastWornAt ? row.lastWornAt.toISOString() : null,
    lastCleanedAt: row.lastCleanedAt ? row.lastCleanedAt.toISOString() : null,
    availabilityStatus: row.availabilityStatus,
    expectedAvailableAt: row.expectedAvailableAt,
    careMethodOverride: row.careMethodOverride,
    wearsBeforeCleanOverride: row.wearsBeforeCleanOverride,
    manualAvailabilityOverride: row.manualAvailabilityOverride,
  };
}
