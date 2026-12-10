// Phase 4 of the local-first migration (docs/architecture/local-first-migration-assessment.md):
// one-time migration of existing closet items from the current backend-first
// source into the new local SQLite + local image store. Reference
// implementation for the ~20 remaining domains, same role
// lib/db/repositories/closet-items.repository.ts played for Phase 2.
//
// NOT INVOKED ANYWHERE YET. Running this for real requires the actual
// running app (to call the live closetService.getItems() and fetch real
// image bytes over the network) -- there is no way to test "zero data
// loss against a real account's real wardrobe" without a real device and
// a real account, neither of which exist in this environment. What CAN
// be verified here, and is: the transform/dedupe/error-handling logic
// itself, against synthetic data and mocked image I/O (see
// __tests__/migrate-closet-items.test.ts) -- the same shape of
// verification this session's NAS-migration scripts
// (backend/scripts/backfill-*.ts) used before ever being run against
// real production data.
//
// Image download + save are injected, not imported directly, for two
// reasons: (1) testability -- a real fetch() and a real
// lib/images/local-image-store.ts call are both as untestable under
// vitest as expo-sqlite/expo-file-system themselves; (2) it's the right
// seam regardless of testing -- this same function should be reusable
// against a differently-sourced image (e.g. a local file:// URI already
// on-device from the Share Extension handoff) without caring how the
// bytes were obtained.

import { eq } from 'drizzle-orm';
import type { ClosetItem } from '@/types/closet';
import type { AnyVestureDb } from '../db/repositories/closet-items.repository';
import { closetItems } from '../db/schema';
import type { ImageCategory } from '../images/image-paths';

export type ImageDownloadResult = { bytes: Uint8Array; mimeType: string };
export type DownloadImage = (url: string) => Promise<ImageDownloadResult | null>;

/**
 * Authenticated download for a URL on our own backend (the tier-sketch
 * route requires the sketch owner's session Bearer token). The result
 * discriminates the cases the caller must treat differently, which a
 * plain null cannot express: 'not-found' means the backend has no sketch
 * for that request/tier (unrecoverable — the row is honestly marked
 * failed), while 'failed' means a transient/auth problem (leave the row
 * untouched so a later run can retry).
 */
export type AuthenticatedImageDownloadResult =
  | { status: 'ok'; bytes: Uint8Array; mimeType: string }
  | { status: 'not-found' }
  | { status: 'failed'; reason: string };
export type DownloadAuthenticatedImage = (url: string, token: string) => Promise<AuthenticatedImageDownloadResult>;
export type SaveImage = (
  category: ImageCategory,
  id: string,
  bytes: Uint8Array,
  mimeType: string,
) => Promise<{ imagePath: string; thumbnailPath: string }>;

export type ClosetItemMigrationOutcome =
  | { id: string; status: 'migrated' }
  | { id: string; status: 'already-present' }
  | { id: string; status: 'failed'; reason: string };

export type ClosetItemMigrationResult = {
  outcomes: ClosetItemMigrationOutcome[];
  migrated: number;
  alreadyPresent: number;
  failed: number;
};

async function migrateOneImage(
  url: string | null,
  category: ImageCategory,
  id: string,
  downloadImage: DownloadImage,
  saveImage: SaveImage,
): Promise<{ path: string | null; thumbnailPath: string | null; mimeType: string | null }> {
  if (!url) return { path: null, thumbnailPath: null, mimeType: null };
  const downloaded = await downloadImage(url);
  if (!downloaded) return { path: null, thumbnailPath: null, mimeType: null };
  const saved = await saveImage(category, id, downloaded.bytes, downloaded.mimeType);
  // The thumbnail was generated alongside the original by saveImage — keep
  // its path on the row so the grid renders the 400px file, not the
  // full-resolution download.
  return { path: saved.imagePath, thumbnailPath: saved.thumbnailPath, mimeType: downloaded.mimeType };
}

/**
 * Migrates a batch of closet items. Idempotent -- an item whose id
 * already exists locally is reported as 'already-present' and left
 * untouched, never re-downloaded or overwritten, so this is safe to
 * re-run after a partial/interrupted run (Part 8 of the original
 * migration brief: "interrupted migration recovery").
 */
export async function migrateClosetItems(
  items: ClosetItem[],
  database: AnyVestureDb,
  deps: { downloadImage: DownloadImage; saveImage: SaveImage },
): Promise<ClosetItemMigrationResult> {
  const outcomes: ClosetItemMigrationOutcome[] = [];

  for (const item of items) {
    try {
      const existing = await database.select().from(closetItems).where(eq(closetItems.id, item.id)).limit(1);
      if (existing.length > 0) {
        outcomes.push({ id: item.id, status: 'already-present' });
        continue;
      }

      const [uploaded, sketched] = await Promise.all([
        migrateOneImage(item.uploadedImageUrl, 'closet-item-upload', item.id, deps.downloadImage, deps.saveImage),
        migrateOneImage(item.sketchImageUrl, 'closet-item-sketch', item.id, deps.downloadImage, deps.saveImage),
      ]);

      const savedAt = new Date(item.savedAt);
      await database.insert(closetItems).values({
        id: item.id,
        title: item.title,
        brand: item.brand,
        size: item.size,
        category: item.category,
        subcategory: item.subcategory ?? null,
        primaryColor: item.primaryColor ?? null,
        colorFamily: item.colorFamily ?? null,
        material: item.material ?? null,
        formality: item.formality ?? null,
        silhouette: item.silhouette ?? null,
        season: item.season ?? null,
        weight: item.weight ?? null,
        pattern: item.pattern ?? null,
        notes: item.notes ?? null,
        fitStatus: item.fitStatus ?? null,
        lensShape: item.lensShape ?? null,
        frameColor: item.frameColor ?? null,
        uploadedImagePath: uploaded.path,
        uploadedImageMimeType: uploaded.mimeType,
        uploadedImageThumbnailPath: uploaded.thumbnailPath,
        sketchImagePath: sketched.path,
        sketchImageMimeType: sketched.mimeType,
        sketchImageThumbnailPath: sketched.thumbnailPath,
        sketchStatus: item.sketchStatus,
        timesAnchored: item.anchorCount ?? item.anchorToOutfitCount ?? 0,
        matchCount: item.matchCount ?? item.matchedToRecommendationCount ?? 0,
        savedAt,
        createdAt: savedAt,
        updatedAt: savedAt,
      });

      outcomes.push({ id: item.id, status: 'migrated' });
    } catch (error) {
      outcomes.push({ id: item.id, status: 'failed', reason: error instanceof Error ? error.message : String(error) });
    }
  }

  return {
    outcomes,
    migrated: outcomes.filter((o) => o.status === 'migrated').length,
    alreadyPresent: outcomes.filter((o) => o.status === 'already-present').length,
    failed: outcomes.filter((o) => o.status === 'failed').length,
  };
}
