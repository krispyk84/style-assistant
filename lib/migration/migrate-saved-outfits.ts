// One-time migration of existing "Create a Look" favourited outfits from
// the direct-Supabase source (lib/supabase-data.ts's fetchSavedOutfitsFromSupabase)
// into the local savedOutfits table (source='create-a-look') -- same role
// migrate-closet-items.ts played for closet items. This migration is a pure
// data copy and does NO image download here: a saved outfit's sketchImageUrl
// is reconstructed live at read time (lib/outfit-sketch-url.ts) when it is
// a local sketch, and left as the backend tier-sketch route when it is a
// legacy cloud sketch.
//
// That "no image download" decision was REVERSED for sketches by R4-D, in
// a SEPARATE pass — not here: lib/migration/migrate-saved-outfit-sketches.ts
// runs after this migration (see useMigrateFavouritesAndWeekPlan.ts) and
// downloads + localizes any sketch still pointing at the backend route.
// This function stays image-free so the data copy itself never depends on
// the backend still serving images.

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
