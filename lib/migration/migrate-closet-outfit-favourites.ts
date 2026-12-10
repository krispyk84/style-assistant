// One-time migration of existing "Generate 5 Outfits" (closet-only)
// favourited outfits from the backend (GET /closet-outfit-sync/favourites)
// into the local savedOutfits table (source='closet-only').
//
// Unlike saved-outfits/week-plan's create-a-look pair, THIS domain's own
// generation is already fully on-device (lib/closet-ai/closet-outfit-generation-service.ts) --
// so, consistent with that, a migrated outfit's sketch image is downloaded
// and saved as a real local file here too, not left pointing at the
// (eventually shut-down) backend's storage. Image download is injected,
// not imported directly -- see migrate-closet-items.ts's header comment for
// why (testability + the right seam regardless of testing).

import { eq } from 'drizzle-orm';
import type { AnyVestureDb } from '../db/repositories/closet-items.repository';
import { savedOutfits } from '../db/schema';
import type { DownloadImage, SaveImage } from './migrate-closet-items';
import type { SavedClosetOutfit } from '@/lib/closet-outfit-storage';

export type ClosetOutfitFavouriteMigrationOutcome =
  | { id: string; status: 'migrated' }
  | { id: string; status: 'already-present' }
  | { id: string; status: 'failed'; reason: string };

export type ClosetOutfitFavouriteMigrationResult = {
  outcomes: ClosetOutfitFavouriteMigrationOutcome[];
  migrated: number;
  alreadyPresent: number;
  failed: number;
};

/** Idempotent -- an id already present locally is left untouched, never re-downloaded or overwritten. */
export async function migrateClosetOutfitFavourites(
  items: SavedClosetOutfit[],
  database: AnyVestureDb,
  deps: { downloadImage: DownloadImage; saveImage: SaveImage; resolveImageUri: (path: string) => string },
): Promise<ClosetOutfitFavouriteMigrationResult> {
  const outcomes: ClosetOutfitFavouriteMigrationOutcome[] = [];

  for (const item of items) {
    try {
      const existing = await database.select().from(savedOutfits).where(eq(savedOutfits.id, item.id)).limit(1);
      if (existing.length > 0) {
        outcomes.push({ id: item.id, status: 'already-present' });
        continue;
      }

      let outfit = item.outfit;
      const sketchUrl = outfit.sketchImageUrl;
      if (sketchUrl && sketchUrl.startsWith('https://')) {
        const downloaded = await deps.downloadImage(sketchUrl);
        if (downloaded) {
          const saved = await deps.saveImage('tier-sketch', item.id, downloaded.bytes, downloaded.mimeType);
          outfit = { ...outfit, sketchImageUrl: deps.resolveImageUri(saved.imagePath) };
        }
      }

      const savedAt = new Date(item.savedAt);
      await database.insert(savedOutfits).values({
        id: item.id,
        requestId: item.id,
        source: 'closet-only',
        input: { formality: item.formality },
        recommendation: outfit,
        savedAt,
        deletedAt: null,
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
