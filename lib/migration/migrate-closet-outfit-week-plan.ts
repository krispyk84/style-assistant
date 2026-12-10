// One-time migration of existing "Generate 5 Outfits" (closet-only)
// week-planned outfits from the backend (GET /closet-outfit-sync/week-plan)
// into the local weekPlanItems table (source='closet-only'). Same image-
// download treatment as migrate-closet-outfit-favourites.ts -- see its
// header comment for why.
//
// Idempotent, keyed by dayKey (weekPlanItems' own unique constraint): a day
// already occupied locally -- by EITHER source -- is left untouched, never
// replaced.

import { eq } from 'drizzle-orm';
import { randomUuid } from '@/lib/uuid';
import type { AnyVestureDb } from '../db/repositories/closet-items.repository';
import { weekPlanItems } from '../db/schema';
import type { DownloadImage, SaveImage } from './migrate-closet-items';
import type { ClosetWeekPlanItem } from '@/lib/closet-outfit-storage';

export type ClosetOutfitWeekPlanMigrationOutcome =
  | { dayKey: string; status: 'migrated' }
  | { dayKey: string; status: 'already-present' }
  | { dayKey: string; status: 'failed'; reason: string };

export type ClosetOutfitWeekPlanMigrationResult = {
  outcomes: ClosetOutfitWeekPlanMigrationOutcome[];
  migrated: number;
  alreadyPresent: number;
  failed: number;
};

export async function migrateClosetOutfitWeekPlan(
  items: ClosetWeekPlanItem[],
  database: AnyVestureDb,
  deps: { downloadImage: DownloadImage; saveImage: SaveImage; resolveImageUri: (path: string) => string },
): Promise<ClosetOutfitWeekPlanMigrationResult> {
  const outcomes: ClosetOutfitWeekPlanMigrationOutcome[] = [];

  for (const item of items) {
    try {
      const existing = await database.select().from(weekPlanItems).where(eq(weekPlanItems.dayKey, item.dayKey)).limit(1);
      if (existing.length > 0) {
        outcomes.push({ dayKey: item.dayKey, status: 'already-present' });
        continue;
      }

      let outfit = item.outfit;
      const sketchUrl = outfit.sketchImageUrl;
      if (sketchUrl && sketchUrl.startsWith('https://')) {
        const downloaded = await deps.downloadImage(sketchUrl);
        if (downloaded) {
          const saved = await deps.saveImage('tier-sketch', outfit.id, downloaded.bytes, downloaded.mimeType);
          outfit = { ...outfit, sketchImageUrl: deps.resolveImageUri(saved.imagePath) };
        }
      }

      await database.insert(weekPlanItems).values({
        id: randomUuid(),
        dayKey: item.dayKey,
        dayLabel: item.dayLabel,
        source: 'closet-only',
        requestId: outfit.id,
        input: { formality: item.formality },
        recommendation: outfit,
        assignedAt: new Date(item.assignedAt),
        deletedAt: null,
      });

      outcomes.push({ dayKey: item.dayKey, status: 'migrated' });
    } catch (error) {
      outcomes.push({ dayKey: item.dayKey, status: 'failed', reason: error instanceof Error ? error.message : String(error) });
    }
  }

  return {
    outcomes,
    migrated: outcomes.filter((o) => o.status === 'migrated').length,
    alreadyPresent: outcomes.filter((o) => o.status === 'already-present').length,
    failed: outcomes.filter((o) => o.status === 'failed').length,
  };
}
