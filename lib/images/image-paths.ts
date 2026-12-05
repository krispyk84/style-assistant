// Pure, dependency-free path/naming logic for Phase 3's local image store
// (docs/architecture/local-first-migration-assessment.md). Deliberately
// has ZERO import of expo-file-system (or anything else native) so it can
// be unit-tested directly -- see local-image-store.ts's header comment
// for why the actual file I/O can't be.

/**
 * One directory per owning table, not the old backend's generic
 * UploadedImageCategory -- there's no shared UploadedImage indirection
 * table anymore (lib/db/schema.ts's header comment, point #2), so each
 * category maps directly to the table that owns images of that kind.
 */
export type ImageCategory =
  | 'closet-item-upload'
  | 'closet-item-sketch'
  | 'tier-sketch'
  | 'trip-anchor'
  | 'compatibility-check'
  | 'selfie-review'
  | 'fragrance-upload'
  | 'fragrance-sketch'
  | 'haircut-headshot'
  | 'haircut-option'
  | 'trend-sketch'
  | 'color-swatch';

const SAFE_EXTENSION_PATTERN = /^[a-z0-9]+$/;
const DEFAULT_EXTENSION = 'jpg';

/**
 * Normalizes an arbitrary extension (from a mime type, an original
 * filename, or a URI's trailing segment) to something safe to put in a
 * filename -- lowercase, alphanumeric only, falling back to .jpg for
 * anything unrecognized rather than propagating a weird/empty value into
 * a path.
 */
export function normalizeExtension(rawExtension: string | null | undefined): string {
  const candidate = (rawExtension ?? '').toLowerCase().replace(/^\./, '');
  if (SAFE_EXTENSION_PATTERN.test(candidate) && candidate.length <= 5) return candidate;
  return DEFAULT_EXTENSION;
}

export function extensionFromMimeType(mimeType: string | null | undefined): string {
  if (!mimeType) return DEFAULT_EXTENSION;
  const subtype = mimeType.split('/')[1];
  return normalizeExtension(subtype);
}

/**
 * The relative storage key for one image -- stable, content-independent
 * (id-based, not content-hash-based, matching the existing app-wide
 * convention of client-generated ids), and namespaced by category so
 * files for different owning tables never collide even if two rows
 * happen to share an id value from different id spaces.
 */
export function buildImageStorageKey(category: ImageCategory, id: string, extension: string): string {
  return `${category}/${id}.${normalizeExtension(extension)}`;
}

/** The companion thumbnail's storage key, alongside the original. */
export function buildThumbnailStorageKey(category: ImageCategory, id: string, extension: string): string {
  return `${category}/${id}.thumb.${normalizeExtension(extension)}`;
}
