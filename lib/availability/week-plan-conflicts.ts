// Project Rotation Package 4 — ROTATION_AVAILABILITY_CONTRACT.md's
// enforcement point #5: the one genuinely new problem class (no existing
// generation-pipeline analogue). Purely a READ path: surfaces a conflict
// list for a caller (Week's own data hook, once Package 5 wires it in —
// never week-plan-storage.ts itself, keeping storage pure) to render as a
// non-destructive notice. Never mutates the plan passed in, never writes
// to the database, never auto-removes or auto-swaps a planned day.

import type { AnyVestureDb } from '../db/repositories/closet-items.repository';
import { getClosetItemById } from '../db/repositories/closet-items.repository';
import { resolveAvailability } from '../../domain/closet/garment-availability';

export type WeekPlanConflictCheckInput = {
  dayKey: string;
  weekPlanItemId: string;
  closetItemIds: string[];
};

export type WeekPlanAvailabilityConflict = {
  dayKey: string;
  weekPlanItemId: string;
  closetItemId: string;
  expectedAvailableAt?: string;
};

/**
 * Flags a planned day whose garment is currently unavailable AND not
 * expected back before that day (or has no known return date at all —
 * conservatively flagged too, since there's nothing to reassure against).
 * A garment expected back before the planned day is never flagged, even
 * though it's unavailable right now.
 */
export async function findWeekPlanAvailabilityConflicts(
  plan: WeekPlanConflictCheckInput[],
  asOfDateKey: string,
  database: AnyVestureDb,
): Promise<WeekPlanAvailabilityConflict[]> {
  const uniqueItemIds = Array.from(new Set(plan.flatMap((day) => day.closetItemIds)));
  const itemsById = new Map<string, Awaited<ReturnType<typeof getClosetItemById>>>();
  for (const id of uniqueItemIds) {
    itemsById.set(id, await getClosetItemById(id, database));
  }

  const conflicts: WeekPlanAvailabilityConflict[] = [];
  for (const day of plan) {
    for (const closetItemId of day.closetItemIds) {
      const item = itemsById.get(closetItemId);
      if (!item) continue;
      const verdict = resolveAvailability(item, asOfDateKey);
      if (verdict.status !== 'unavailable') continue;
      if (!verdict.expectedAvailableAt || day.dayKey < verdict.expectedAvailableAt) {
        conflicts.push({
          dayKey: day.dayKey,
          weekPlanItemId: day.weekPlanItemId,
          closetItemId,
          ...(verdict.expectedAvailableAt ? { expectedAvailableAt: verdict.expectedAvailableAt } : {}),
        });
      }
    }
  }
  return conflicts;
}
