// One-time migration of existing "Create a Look" week-planned outfits from
// the direct-Supabase source (lib/supabase-data.ts's fetchWeekPlanFromSupabase)
// into the local weekPlanItems table (source='create-a-look'). Pure data
// copy, no image download here — the sketch download is the separate R4-D
// pass in lib/migration/migrate-saved-outfit-sketches.ts, which runs after
// this migration (see useMigrateFavouritesAndWeekPlan.ts); same split as
// migrate-saved-outfits.ts.
//
// Idempotent, but keyed by dayKey rather than id (weekPlanItems' own unique
// constraint): a day already occupied locally -- by EITHER source, since a
// day can only ever hold one assignment -- is left untouched, never
// replaced, so this never clobbers something the user has already set up
// locally since cutting over.

import { eq } from 'drizzle-orm';
import { randomUuid } from '@/lib/uuid';
import type { AnyVestureDb } from '../db/repositories/closet-items.repository';
import { weekPlanItems } from '../db/schema';
import type { WeekPlannedOutfit } from '@/types/style';

export type WeekPlanMigrationOutcome =
  | { dayKey: string; status: 'migrated' }
  | { dayKey: string; status: 'already-present' }
  | { dayKey: string; status: 'failed'; reason: string };

export type WeekPlanMigrationResult = {
  outcomes: WeekPlanMigrationOutcome[];
  migrated: number;
  alreadyPresent: number;
  failed: number;
};

export async function migrateWeekPlan(items: WeekPlannedOutfit[], database: AnyVestureDb): Promise<WeekPlanMigrationResult> {
  const outcomes: WeekPlanMigrationOutcome[] = [];

  for (const item of items) {
    try {
      const existing = await database.select().from(weekPlanItems).where(eq(weekPlanItems.dayKey, item.dayKey)).limit(1);
      if (existing.length > 0) {
        outcomes.push({ dayKey: item.dayKey, status: 'already-present' });
        continue;
      }

      await database.insert(weekPlanItems).values({
        id: randomUuid(),
        dayKey: item.dayKey,
        dayLabel: item.dayLabel,
        source: 'create-a-look',
        requestId: item.requestId,
        input: item.input,
        recommendation: item.recommendation,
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
