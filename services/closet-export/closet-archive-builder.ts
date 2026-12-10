// On-device closet ZIP archive builder (R4-C). Pure file assembly — no AI
// calls, no network, no key.
//
// Memory model (read before changing this): the archive is assembled with
// fflate's streaming `Zip` API, one image at a time. Each image's bytes are
// read, pushed through a `ZipPassThrough` (level 0 — already-compressed
// JPEG/PNG is stored, never recompressed), and released before the next
// image is read, so the closet's source photos are NEVER all held in
// memory at once (the failure mode `zipSync` over the full byte set has:
// a few hundred photos reach hundreds of MB of Uint8Array and risk being
// killed on older iPhones). The emitted ZIP chunks are handed to the
// caller-provided `onChunk` sink as they arrive.
//
// The sink is injectable on purpose: the service below uses an in-memory
// accumulating sink because `downloadArchive()` must return an
// `ArrayBuffer` to the (unchanged) `useClosetExport` hook — a file on disk
// alone cannot satisfy that contract. A future contract change (return a
// file URI instead) can swap in a `FileHandle.writeBytes` sink with zero
// changes here: `expo-file-system`'s FileHandle auto-advances its offset
// on every write, which is exactly the streaming-to-disk pattern. Until
// then the shipped assembly is chunked in-memory with a size warning above
// LARGE_EXPORT_WARNING_BYTES — see the service's note, and do not silently
// replace this with `zipSync`.
//
// Partial local data: a row whose image/sketch file is missing on disk (or
// unreadable, or not a local file:// URI) is still exported with
// hasOriginalImage/hasSketch false and a null pointer — it never throws
// and never drops the row.

import { Zip, ZipPassThrough } from 'fflate';

import {
  slugify,
  toCsv,
  GARMENT_CSV_COLUMNS,
  FRAGRANCE_CSV_COLUMNS,
  WARDROBE_CSV_COLUMNS,
  buildGarmentExportRow,
  buildFragranceExportRow,
  buildWardrobeExportRow,
  buildClosetExportManifest,
  type ClosetExportGarmentRow,
  type ClosetExportFragranceRow,
  type ClosetExportWardrobeInput,
  type ClosetExportWardrobeRow,
} from '@/domain/closet/closet-export-format';
import { normalizeExtension } from '@/lib/images/image-paths';
import type { ClosetItem } from '@/types/closet';
import type { UserFragrance } from '@/types/fragrance';

/** Above this many source-image bytes, the export is flagged large (see the service). Heuristic for older-iPhone jetsam headroom — needs device verification. */
export const LARGE_EXPORT_WARNING_BYTES = 200 * 1024 * 1024;

export type ClosetArchiveInput = {
  garments: ClosetItem[];
  fragrances: UserFragrance[];
  /** Wardrobes to record in the manifest + wardrobes.csv (C01). Export-only: there is no restore path, so this is a record, not a backup. Defaults to []. */
  wardrobes?: ClosetExportWardrobeInput[];
  /** Reads one image's bytes. Return null (or throw) for a missing/unreadable file — the row still exports. Called strictly one file at a time, in order. */
  readImageBytes: (uri: string) => Promise<Uint8Array | null>;
  /** Receives each emitted ZIP chunk, in order; `final` is true on the last chunk. */
  onChunk: (chunk: Uint8Array, final: boolean) => void;
  /** Injectable for deterministic tests; defaults to now. */
  exportedAt?: string;
  /** Injectable for tests; defaults to LARGE_EXPORT_WARNING_BYTES. */
  sizeWarningBytes?: number;
};

export type ClosetArchiveResult = {
  garmentCount: number;
  fragranceCount: number;
  wardrobeCount: number;
  /** Bytes of image data read from disk. */
  totalSourceBytes: number;
  /** Bytes of ZIP data emitted to the sink. */
  totalZipBytes: number;
  /** Images/sketches skipped because the file was missing or unreadable. */
  skippedImageCount: number;
  /** True when totalSourceBytes exceeds LARGE_EXPORT_WARNING_BYTES. */
  sizeWarning: boolean;
};

const textEncoder = new TextEncoder();

function extensionFromUri(uri: string): string {
  const lastSegment = uri.split('/').pop() ?? '';
  const dotIndex = lastSegment.lastIndexOf('.');
  return normalizeExtension(dotIndex >= 0 ? lastSegment.slice(dotIndex + 1) : null);
}

export async function buildClosetArchive(input: ClosetArchiveInput): Promise<ClosetArchiveResult> {
  let totalZipBytes = 0;
  let zipError: Error | null = null;
  let resolveDone: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  const zip = new Zip((error, chunk, final) => {
    if (error) {
      zipError = error;
      resolveDone();
      return;
    }
    totalZipBytes += chunk.length;
    input.onChunk(chunk, final);
    if (final) resolveDone();
  });

  let totalSourceBytes = 0;
  let skippedImageCount = 0;

  // Adds one image/sketch file to the archive, streaming its bytes straight
  // through. Returns the entry path, or null when there is nothing to add
  // (no URI, not a local file, or the file is gone/unreadable) — never throws.
  async function addImageFile(entryPath: string, uri: string | null): Promise<string | null> {
    if (!uri || !uri.startsWith('file://')) return null;
    let bytes: Uint8Array | null = null;
    try {
      bytes = await input.readImageBytes(uri);
    } catch {
      bytes = null;
    }
    if (!bytes || bytes.length === 0) {
      skippedImageCount += 1;
      return null;
    }
    totalSourceBytes += bytes.length;
    const entryPathWithExt = `${entryPath}.${extensionFromUri(uri)}`;
    const entry = new ZipPassThrough(entryPathWithExt);
    zip.add(entry);
    entry.push(bytes, true);
    return entryPathWithExt;
  }

  function addTextFile(name: string, text: string): void {
    const entry = new ZipPassThrough(name);
    zip.add(entry);
    entry.push(textEncoder.encode(text), true);
  }

  const garmentRows: ClosetExportGarmentRow[] = [];
  for (const item of input.garments) {
    const slug = slugify(item.title, item.id);
    const imageFile = await addImageFile(`images/garments/${slug}`, item.uploadedImageUrl);
    const sketchFile = await addImageFile(`sketches/garments/${slug}`, item.sketchImageUrl);
    garmentRows.push(buildGarmentExportRow(item, imageFile, sketchFile));
  }

  const fragranceRows: ClosetExportFragranceRow[] = [];
  for (const entry of input.fragrances) {
    const slug = slugify(`${entry.fragrance.brand} ${entry.fragrance.name}`, entry.id);
    const imageFile = await addImageFile(`images/fragrances/${slug}`, entry.originalImageUrl);
    const sketchFile = await addImageFile(`sketches/fragrances/${slug}`, entry.bottleSketchUrl);
    fragranceRows.push(buildFragranceExportRow(entry, imageFile, sketchFile));
  }

  const wardrobeRows: ClosetExportWardrobeRow[] = (input.wardrobes ?? []).map(buildWardrobeExportRow);

  // Manifest + CSVs last, exactly like the backend: they need the rows
  // (with their imageFile/sketchFile pointers) to exist first.
  const manifest = buildClosetExportManifest(
    input.exportedAt ?? new Date().toISOString(),
    garmentRows,
    fragranceRows,
    wardrobeRows,
  );
  addTextFile('closet-export.json', JSON.stringify(manifest, null, 2));
  addTextFile('garments.csv', toCsv(garmentRows, GARMENT_CSV_COLUMNS));
  addTextFile('fragrances.csv', toCsv(fragranceRows, FRAGRANCE_CSV_COLUMNS));
  addTextFile('wardrobes.csv', toCsv(wardrobeRows, WARDROBE_CSV_COLUMNS));

  zip.end();
  await done;
  if (zipError) throw zipError;

  return {
    garmentCount: garmentRows.length,
    fragranceCount: fragranceRows.length,
    wardrobeCount: wardrobeRows.length,
    totalSourceBytes,
    totalZipBytes,
    skippedImageCount,
    sizeWarning: totalSourceBytes > (input.sizeWarningBytes ?? LARGE_EXPORT_WARNING_BYTES),
  };
}
