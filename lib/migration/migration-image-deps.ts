// Shared downloadImage/saveImage dependency implementations for the
// migration functions in this directory -- extracted once both
// migrate-closet-items.ts's caller (useMigrateCloset.ts) and the
// closet-outfit favourites/week-plan migrations needed the exact same
// fetch-then-save-locally logic.

import { saveImage, imageUriFor } from '@/lib/images/local-image-store';
import type { DownloadImage, SaveImage } from './migrate-closet-items';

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

export const saveImageDep: SaveImage = async (category, id, bytes, mimeType) => {
  const saved = await saveImage(category, id, bytes, mimeType);
  return { imagePath: saved.imagePath, thumbnailPath: saved.thumbnailPath };
};

export const resolveImageUri = imageUriFor;
