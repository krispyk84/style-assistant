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
// Type-only imports — erased at compile time, so this file never pulls in
// lib/closet-outfit-storage.ts's or types/style.ts's own runtime deps
// (lib/db/client.ts's expo-sqlite included) and stays directly
// unit-testable, same discipline lib/week-days.ts already follows.
import type { WeekPlannedOutfit } from '../../types/style';
import type { ClosetWeekPlanItem } from '../closet-outfit-storage';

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
 * Project Rotation Package 5, Workstream F — builds the read-only plan
 * `findWeekPlanAvailabilityConflicts` checks against, from the exact
 * shapes useWeekPlan.ts already holds. AI-recommended days contribute
 * only their already-resolved `closetItemIds` (a free-text suggested
 * piece with no real closet item has nothing to check, by design);
 * closet-only days contribute every real item in the outfit, since every
 * piece there is a real ClosetItem by construction. A day with no real
 * closet references at all is simply omitted.
 */
export function buildConflictCheckPlan(items: WeekPlannedOutfit[], closetItems: ClosetWeekPlanItem[]): WeekPlanConflictCheckInput[] {
  const fromAiDays = items
    .map((item) => ({ dayKey: item.dayKey, weekPlanItemId: `ai:${item.dayKey}`, closetItemIds: item.recommendation.closetItemIds ?? [] }))
    .filter((day) => day.closetItemIds.length > 0);
  const fromClosetDays = closetItems.map((item) => ({
    dayKey: item.dayKey,
    weekPlanItemId: `closet:${item.dayKey}`,
    closetItemIds: item.outfit.items.map((i) => i.id),
  }));
  return [...fromAiDays, ...fromClosetDays];
}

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
