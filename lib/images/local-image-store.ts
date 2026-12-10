// Durable local image storage (Phase 3 of the local-first migration --
// docs/architecture/local-first-migration-assessment.md). Not wired into
// any screen yet -- hooks/use-image-picker.ts and use-uploaded-image.ts
// still upload to the backend exactly as before. This module exists so
// that cutover (Phase 5/6, once the backend dependency it's currently
// paired with is actually being removed) has something ready to switch
// to, rather than designing it under time pressure at that point.
//
// NOT UNIT-TESTED, deliberately, consistent with this codebase's existing
// convention for expo-file-system/expo-image-manipulator-touching code
// (lib/share-handoff.ts, app/(app)/useClosetExport.ts have no test files
// either) -- importing expo-file-system under vitest fails the same way
// expo-sqlite does (it transitively pulls in react-native, whose Flow
// syntax vitest's Rolldown-based transform cannot parse; confirmed
// directly, not assumed). All path/naming logic that CAN be isolated
// from the native module lives in image-paths.ts instead, and is fully
// unit-tested there. This file needs on-device or simulator verification,
// not vitest, before it's ever wired into a real screen.
//
// Design, per the architecture assessment §5 / §9:
// - Stored under Paths.document (persists across app restarts and
//   suspensions, NOT auto-evicted under memory pressure the way Caches
//   is) -- same reasoning lib/share-handoff.ts already documents for its
//   own shared-images directory, and the exact opposite of the bug this
//   phase exists to fix (an original photo's only durable copy today is
//   a loosely-coupled backend row that can be deleted independently of
//   the ClosetItem that references it).
// - One image = one row's own path column (lib/db/schema.ts), never a
//   separate UploadedImage-style table -- deleting the owning row is the
//   only thing that can ever orphan the reference, and this module's
//   deleteImage must always be called in the same operation.
// - A thumbnail is generated alongside the original at save time (not
//   computed on every render) via the same expo-image-manipulator
//   pipeline already used for upload compression (hooks/use-image-picker.ts).

import { Directory, File, Paths } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import { type ImageCategory, buildImageStorageKey, buildThumbnailStorageKey, extensionFromMimeType, extractRelativeImageKey } from './image-paths';

const THUMBNAIL_MAX_DIMENSION = 400;
const THUMBNAIL_JPEG_QUALITY = 0.7;

const IMAGES_ROOT = `${Paths.document.uri.replace(/\/$/, '')}/images/`;

function ensureDirFor(storageKey: string): void {
  const dirPath = `${IMAGES_ROOT}${storageKey.split('/').slice(0, -1).join('/')}/`;
  const dir = new Directory(dirPath);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
}

function absoluteUri(storageKey: string): string {
  return `${IMAGES_ROOT}${storageKey}`;
}

export type SavedImage = {
  /** Relative storage key (e.g. "closet-item-upload/abc123.jpg") -- what lib/db/schema.ts's *ImagePath columns store, not an absolute URI. Resolve with imageUriFor() at render time. */
  imagePath: string;
  thumbnailPath: string;
  mimeType: string;
};

/**
 * Persists image bytes (from a pick/capture, or a downloaded AI-generated
 * sketch) to durable local storage under the given category/id, plus a
 * generated thumbnail. Returns the relative paths to store on the owning
 * row -- never the bytes, never an absolute URI (that's imageUriFor's job
 * at render time, kept separate so a future Documents-directory migration
 * doesn't require rewriting every stored path).
 */
async function finishSave(category: ImageCategory, id: string, mimeType: string, file: File): Promise<SavedImage> {
  const extension = extensionFromMimeType(mimeType);
  const imagePath = buildImageStorageKey(category, id, extension);
  const thumbnailPath = buildThumbnailStorageKey(category, id, extension);

  const manipulated = await ImageManipulator.manipulateAsync(
    file.uri,
    [{ resize: { width: THUMBNAIL_MAX_DIMENSION } }],
    { compress: THUMBNAIL_JPEG_QUALITY, format: ImageManipulator.SaveFormat.JPEG },
  );
  const thumbnailFile = new File(absoluteUri(thumbnailPath));
  const manipulatedFile = new File(manipulated.uri);
  manipulatedFile.copy(thumbnailFile);

  return { imagePath, thumbnailPath, mimeType };
}

export async function saveImage(
  category: ImageCategory,
  id: string,
  bytes: Uint8Array,
  mimeType: string,
): Promise<SavedImage> {
  const extension = extensionFromMimeType(mimeType);
  const imagePath = buildImageStorageKey(category, id, extension);
  ensureDirFor(imagePath);
  const file = new File(absoluteUri(imagePath));
  file.write(bytes);
  return finishSave(category, id, mimeType, file);
}

/**
 * Same as saveImage, but for base64-encoded bytes -- the shape OpenAI's
 * image-generation responses arrive in (lib/ai/openai-client.ts). Writing
 * the base64 string directly via expo-file-system's `{ encoding: 'base64' }`
 * avoids depending on a global atob/Buffer polyfill whose availability
 * under Hermes shouldn't be assumed.
 */
export async function saveImageBase64(
  category: ImageCategory,
  id: string,
  base64: string,
  mimeType: string,
): Promise<SavedImage> {
  const extension = extensionFromMimeType(mimeType);
  const imagePath = buildImageStorageKey(category, id, extension);
  ensureDirFor(imagePath);
  const file = new File(absoluteUri(imagePath));
  file.write(base64, { encoding: 'base64' });
  return finishSave(category, id, mimeType, file);
}

/**
 * Deletes an image and its thumbnail. Best-effort per file -- a missing
 * thumbnail (e.g. generated by an older app version before thumbnails
 * existed) must never block deleting the original, and vice versa.
 * Callers MUST call this in the same operation as deleting/updating the
 * owning row -- this module has no reference count or orphan-detection of
 * its own, by design (there is exactly one row that ever owns a given
 * path, per the module header comment).
 */
export function deleteImage(imagePath: string | null | undefined, thumbnailPath: string | null | undefined): void {
  for (const path of [imagePath, thumbnailPath]) {
    if (!path) continue;
    try {
      const file = new File(absoluteUri(path));
      if (file.exists) file.delete();
    } catch {
      // Best-effort, same convention as lib/share-handoff.ts's cleanup deletes.
    }
  }
}

/** Resolves a stored relative path (lib/db/schema.ts's *ImagePath columns) to an absolute file:// URI usable by <Image source={{ uri }}>. Idempotent -- passes an already-absolute URI through unchanged, unless it is a stale absolute URI from a previous container path (D16): then it is rebased onto the current root via its relative key instead of returning a dead path. */
export function imageUriFor(storagePath: string): string {
  if (storagePath.startsWith('file://')) {
    const key = extractRelativeImageKey(storagePath);
    return key ? absoluteUri(key) : storagePath;
  }
  return absoluteUri(storagePath);
}

/**
 * Inverse of imageUriFor -- strips this module's own images-root prefix
 * back to a relative storage key, for a caller that received an already-
 * resolved URI (e.g. from services/uploads's local-first implementation,
 * whose UploadedImageAsset.publicUrl is absolute) and needs to persist the
 * relative form instead. Also handles a stale absolute URI from a previous
 * container path (D16): it still reduces to its relative key. Returns the
 * input unchanged if it isn't under this module's root at all (defensive --
 * never silently corrupt an unrelated URI).
 */
export function pathFromUri(uri: string): string {
  if (uri.startsWith(IMAGES_ROOT)) return uri.slice(IMAGES_ROOT.length);
  return extractRelativeImageKey(uri) ?? uri;
}
