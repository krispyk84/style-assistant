import path from 'node:path';
import { promises as fsPromises } from 'node:fs';

import AdmZip from 'adm-zip';

import {
  slugify,
  toCsv,
  GARMENT_CSV_COLUMNS,
  FRAGRANCE_CSV_COLUMNS,
  buildGarmentExportRow,
  buildFragranceExportRow,
  buildClosetExportManifest,
} from '@vesture/domain/closet/closet-export-format.js';

import { storageConfig } from '../../config/storage.js';
import { closetRepository } from '../closet/closet.repository.js';
import { fragrancesRepository } from '../fragrances/fragrances.repository.js';

// ── Image fetch ──────────────────────────────────────────────────────────────
// Same disk-first/HTTP-fallback strategy as closet-sketch.service.ts's
// imageUrlToDataUrl — works for local-disk files, DB-backed media routes, and
// S3 public URLs alike, since an HTTP fetch of any of those resolves correctly.

async function fetchImageBytes(imageUrl: string): Promise<{ buffer: Buffer; extension: string } | null> {
  const mediaPrefix = `${storageConfig.publicBaseUrl}/media/`;
  if (imageUrl.startsWith(mediaPrefix)) {
    const storageKey = imageUrl.slice(mediaPrefix.length);
    const filePath = path.join(storageConfig.localDirectory, storageKey);
    try {
      const buffer = await fsPromises.readFile(filePath);
      return { buffer, extension: path.extname(storageKey).toLowerCase() || '.jpg' };
    } catch {
      // Not on disk — fall through to HTTP fetch (DB-backed media route or S3).
    }
  }

  try {
    const res = await fetch(imageUrl);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') ?? '';
    const extension = contentType.includes('png') ? '.png' : contentType.includes('webp') ? '.webp' : '.jpg';
    return { buffer: Buffer.from(await res.arrayBuffer()), extension };
  } catch {
    return null;
  }
}

// Fetching hundreds of items' photos/sketches one at a time would make the
// export take minutes and risk a platform request timeout. A small worker
// pool bounds how many image fetches are in flight at once without
// overwhelming the storage backend — order of `results` still matches `items`.
async function mapWithConcurrency<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

const IMAGE_FETCH_CONCURRENCY = 10;

// ── Archive ──────────────────────────────────────────────────────────────────
// slugify, the CSV helpers/columns, and the row/manifest builders live in
// domain/closet/closet-export-format.ts, shared with the on-device
// local-first export (services/closet-export/) so both archives stay
// byte-format-identical.

export const closetExportService = {
  async buildArchive(supabaseUserId: string): Promise<Buffer> {
    const [garments, fragranceEntries] = await Promise.all([
      closetRepository.getItems(supabaseUserId),
      fragrancesRepository.listUserFragrances(supabaseUserId),
    ]);

    const zip = new AdmZip();

    const garmentRows = await mapWithConcurrency(garments, IMAGE_FETCH_CONCURRENCY, async (item) => {
      const slug = slugify(item.title, item.id);
      const [image, sketch] = await Promise.all([
        item.uploadedImageUrl ? fetchImageBytes(item.uploadedImageUrl) : null,
        item.sketchImageUrl ? fetchImageBytes(item.sketchImageUrl) : null,
      ]);

      let imagePath: string | null = null;
      let sketchPath: string | null = null;
      if (image) {
        imagePath = `images/garments/${slug}${image.extension}`;
        zip.addFile(imagePath, image.buffer);
      }
      if (sketch) {
        sketchPath = `sketches/garments/${slug}${sketch.extension}`;
        zip.addFile(sketchPath, sketch.buffer);
      }

      return buildGarmentExportRow({ ...item, savedAt: item.savedAt.toISOString() }, imagePath, sketchPath);
    });

    const fragranceRows = await mapWithConcurrency(fragranceEntries, IMAGE_FETCH_CONCURRENCY, async (entry) => {
      const slug = slugify(`${entry.fragrance.brand} ${entry.fragrance.name}`, entry.id);
      const [image, sketch] = await Promise.all([
        entry.originalImageUrl ? fetchImageBytes(entry.originalImageUrl) : null,
        entry.bottleSketchUrl ? fetchImageBytes(entry.bottleSketchUrl) : null,
      ]);

      let imagePath: string | null = null;
      let sketchPath: string | null = null;
      if (image) {
        imagePath = `images/fragrances/${slug}${image.extension}`;
        zip.addFile(imagePath, image.buffer);
      }
      if (sketch) {
        sketchPath = `sketches/fragrances/${slug}${sketch.extension}`;
        zip.addFile(sketchPath, sketch.buffer);
      }

      return buildFragranceExportRow({ ...entry, createdAt: entry.createdAt.toISOString() }, imagePath, sketchPath);
    });

    const manifest = buildClosetExportManifest(new Date().toISOString(), garmentRows, fragranceRows);

    zip.addFile('closet-export.json', Buffer.from(JSON.stringify(manifest, null, 2)));
    zip.addFile('garments.csv', Buffer.from(toCsv(garmentRows, GARMENT_CSV_COLUMNS)));
    zip.addFile('fragrances.csv', Buffer.from(toCsv(fragranceRows, FRAGRANCE_CSV_COLUMNS)));

    return zip.toBuffer();
  },
};
