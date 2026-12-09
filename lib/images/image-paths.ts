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

/**
 * Derives the companion 400px thumbnail's storage key from a stored image
 * path — the inverse of buildThumbnailStorageKey. Only fires for relative
 * keys under a known category (`closet-item-sketch/<id>.jpg` →
 * `closet-item-sketch/<id>.thumb.jpg`): those keys are only ever written
 * by saveImage/saveImageBase64, which always writes the thumbnail
 * alongside the original, so the derived file exists by construction.
 * Returns null for anything else — an absolute picker/cache URI, an
 * https:// URL, or an unknown category — so callers fall back to the
 * full-resolution image instead of pointing at a file that was never
 * written. Never throws.
 */
export function thumbnailPathForImagePath(imagePath: string | null | undefined): string | null {
  if (!imagePath || imagePath.startsWith('data:') || imagePath.startsWith('http://') || imagePath.startsWith('https://')) return null;
  const key = imagePath.startsWith('file://') ? extractRelativeImageKey(imagePath) : imagePath;
  if (!key) return null;
  const slash = key.indexOf('/');
  if (slash === -1) return null;
  const category = key.slice(0, slash);
  const filename = key.slice(slash + 1);
  if (!IMAGE_CATEGORIES.includes(category)) return null;
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return null;
  const id = filename.slice(0, dot);
  const extension = filename.slice(dot + 1);
  if (!id || id.endsWith('.thumb')) return null;
  return buildThumbnailStorageKey(category as ImageCategory, id, extension);
}

/**
 * The categories a stored image key may start with — the same set as the
 * ImageCategory union, as runtime data, so a stored absolute URI can be
 * checked against it without importing expo-file-system.
 */
const IMAGE_CATEGORIES: readonly string[] = [
  'closet-item-upload',
  'closet-item-sketch',
  'tier-sketch',
  'trip-anchor',
  'compatibility-check',
  'selfie-review',
  'fragrance-upload',
  'fragrance-sketch',
  'haircut-headshot',
  'haircut-option',
  'trend-sketch',
  'color-swatch',
];

/**
 * Extracts the relative storage key (e.g. "haircut-headshot/abc.jpg")
 * from an absolute file:// URI containing an /images/<category>/ path —
 * the shape the local image store writes under Paths.document. Returns
 * null when no /images/<known-category>/ segment exists, so callers can
 * fall back to passing the URI through unchanged.
 *
 * Why this exists (D16): the profile headshot was persisted as an absolute
 * file:// URI. An app reinstall, restore, or container-path change moves
 * Paths.document, so the stored absolute path goes stale while the file
 * itself still exists under the new root. Extracting the relative key at
 * read time makes old stored paths self-heal. The remainder must start
 * with a known category, so an unrelated URI that merely contains
 * "/images/" (a picker temp file, a shared image) is never rewritten.
 */
export function extractRelativeImageKey(uri: string): string | null {
  const marker = '/images/';
  let from = 0;
  for (;;) {
    const index = uri.indexOf(marker, from);
    if (index === -1) return null;
    const remainder = uri.slice(index + marker.length);
    if (IMAGE_CATEGORIES.some((category) => remainder.startsWith(`${category}/`))) return remainder;
    from = index + marker.length;
  }
}

/**
 * Normalizes a stored image reference to the form the store understands:
 * data:/http(s): URIs and already-relative keys pass through unchanged; an
 * absolute file:// URI under an images root is reduced to its relative
 * storage key (see extractRelativeImageKey). Never throws, never returns
 * an empty string for a non-empty input.
 */
export function normalizeStoredImagePath(stored: string): string {
  if (!stored || stored.startsWith('data:') || stored.startsWith('http://') || stored.startsWith('https://')) return stored;
  if (stored.startsWith('file://')) return extractRelativeImageKey(stored) ?? stored;
  return stored;
}
