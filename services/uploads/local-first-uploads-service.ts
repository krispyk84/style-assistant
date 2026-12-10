// Local-first replacement for api-uploads-service.ts, as part of the
// local-first migration's full cutover (docs/architecture/
// local-first-migration-assessment.md). Used by every flow built on
// hooks/use-uploaded-image.ts -- Create a Look's anchor item, Check a
// Piece, Selfie Review, Trip Anchors, and (via SaveToClosetModalContainer,
// which also calls useUploadedImage('anchor-item')) the closet item photo
// picker -- so this one change is the highest-leverage piece of the
// image-capture cutover: no backend /uploads call anywhere in the app
// once this is wired in.
//
// UploadedImageAsset.id IS the relative storage key (e.g.
// "closet-item-upload/<uuid>.jpg"), not a separate generated id with its
// own lookup -- deleteUpload can reconstruct the exact path to remove
// directly from the id string, with no id->path table needed. Nothing
// else in the app interprets this id's internal structure; it's treated
// as an opaque string everywhere except here.

import { File } from 'expo-file-system';
import { saveImage, deleteImage, imageUriFor } from '@/lib/images/local-image-store';
import { buildImageStorageKey, buildThumbnailStorageKey, extensionFromMimeType } from '@/lib/images/image-paths';
import { randomUuid } from '@/lib/uuid';
import type { ApiResponse, DeleteUploadResponse, UploadImageResponse } from '@/types/api';
import type { UploadedImageCategory } from '@/types/media';
import type { UploadsService } from '@/services/uploads/uploads-service';

// hooks/use-uploaded-image.ts's category names map onto
// lib/images/image-paths.ts's ImageCategory union.
const CATEGORY_MAP: Record<UploadedImageCategory, 'closet-item-upload' | 'compatibility-check' | 'selfie-review' | 'haircut-headshot'> = {
  'anchor-item': 'closet-item-upload',
  'candidate-piece': 'compatibility-check',
  selfie: 'selfie-review',
  // Reuses the 'haircut-headshot' on-device folder for any reference headshot
  // of the user -- the profile's own headshot and the haircut planner's are
  // the same kind of image (a real photo of the user's face/body), just two
  // different entry points into storing one.
  headshot: 'haircut-headshot',
};

function storageKeyToThumbnailKey(storageKey: string): string {
  const slash = storageKey.lastIndexOf('/');
  const dir = storageKey.slice(0, slash);
  const filename = storageKey.slice(slash + 1);
  const dot = filename.lastIndexOf('.');
  return `${dir}/${filename.slice(0, dot)}.thumb${filename.slice(dot)}`;
}

export const localFirstUploadsService: UploadsService = {
  async uploadImage(input) {
    try {
      input.onProgress?.(0.1);
      const id = randomUuid();
      const category = CATEGORY_MAP[input.category];
      const file = new File(input.image.uri);
      const bytes = file.bytesSync();
      const mimeType = input.image.mimeType ?? 'image/jpeg';

      const saved = await saveImage(category, id, bytes, mimeType);
      input.onProgress?.(1);

      const response: UploadImageResponse = {
        id: saved.imagePath,
        category: input.category,
        storageProvider: 'local',
        storageKey: saved.imagePath,
        publicUrl: imageUriFor(saved.imagePath),
        originalFilename: input.image.fileName ?? null,
        mimeType,
        width: input.image.width ?? null,
        height: input.image.height ?? null,
        createdAt: new Date().toISOString(),
      };
      return { success: true, data: response, error: null };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'UPLOAD_FAILED', message: error instanceof Error ? error.message : 'Image upload failed.' },
      };
    }
  },

  async deleteUpload(uploadId): Promise<ApiResponse<DeleteUploadResponse>> {
    deleteImage(uploadId, storageKeyToThumbnailKey(uploadId));
    return { success: true, data: { deleted: true }, error: null };
  },
};

export { extensionFromMimeType, buildImageStorageKey, buildThumbnailStorageKey };
