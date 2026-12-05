// One-time migration of existing "Create a Look" favourited outfits from
// the direct-Supabase source (lib/supabase-data.ts's fetchSavedOutfitsFromSupabase)
// into the local savedOutfits table (source='create-a-look') -- same role
// migrate-closet-items.ts played for closet items. No image download here:
// a saved outfit's sketchImageUrl is always reconstructed live from the
// (still backend-dependent) tier-sketch route at read time
// (lib/saved-outfits-storage.ts's buildStableSavedSketchUri), never a
// locally-downloaded file, so there is nothing to fetch -- this migration
// is a pure data copy.

import { eq } from 'drizzle-orm';
import type { AnyVestureDb } from '../db/repositories/closet-items.repository';
import { savedOutfits } from '../db/schema';
import type { SavedOutfit } from '@/types/style';

export type SavedOutfitMigrationOutcome =
  | { id: string; status: 'migrated' }
  | { id: string; status: 'already-present' }
  | { id: string; status: 'failed'; reason: string };

export type SavedOutfitMigrationResult = {
  outcomes: SavedOutfitMigrationOutcome[];
  migrated: number;
  alreadyPresent: number;
  failed: number;
};

/** Idempotent -- an id already present locally is left untouched, never overwritten, same as migrateClosetItems. */
export async function migrateSavedOutfits(items: SavedOutfit[], database: AnyVestureDb): Promise<SavedOutfitMigrationResult> {
  const outcomes: SavedOutfitMigrationOutcome[] = [];

  for (const item of items) {
    try {
      const existing = await database.select().from(savedOutfits).where(eq(savedOutfits.id, item.id)).limit(1);
      if (existing.length > 0) {
        outcomes.push({ id: item.id, status: 'already-present' });
        continue;
      }

      const savedAt = new Date(item.savedAt);
      await database.insert(savedOutfits).values({
        id: item.id,
        requestId: item.requestId,
        source: 'create-a-look',
        input: item.input,
        recommendation: item.recommendation,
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
