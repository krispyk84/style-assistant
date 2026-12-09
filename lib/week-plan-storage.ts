// Local-first migration: week-planned "Create a Look" (tier/trip-generation)
// outfits now live in lib/db's weekPlanItems table (source='create-a-look'),
// not AsyncStorage -- this file keeps its exact public function
// names/signatures so every existing call site (WeekScreen.tsx,
// useWeekPlan.ts, useWeekPlanActions.ts, useHistoryActions.ts,
// app/results/result-actions.ts, week-picker-modal.tsx) needed zero changes
// beyond this file's own internals.
//
// The old dual-write/reconciliation machinery (markActive/markDeleted, the
// fire-and-forget reconcileWeekPlan() trigger, the "reconciliation-only"
// single-record helpers) is gone -- this database IS the source of truth
// now, there is no remote copy left to reconcile against for this domain
// (see lib/db/schema.ts's header comment, point #4).

import { db } from '@/lib/db/client';
import {
  getWeekPlanItemsBySource,
  upsertWeekPlanItemForDay,
  removeWeekPlanItemByDayKey,
} from '@/lib/db/repositories/week-plan-items.repository';
import type { WeekPlanItemRow } from '@/lib/db/repositories/week-plan-items.repository';
import { imageUriFor } from '@/lib/images/local-image-store';
import { resolveSavedSketchImageUrl } from '@/lib/outfit-sketch-url';
import { randomUuid } from '@/lib/uuid';
import { stripLegacySketchImageData } from '@/lib/outfit-utils';
import { getLocalDayKey, getNextSevenDays } from '@/lib/week-days';
import type { CreateLookInput, LookRecommendation } from '@/types/look-request';
import type { WeekPlannedOutfit } from '@/types/style';

const SOURCE = 'create-a-look';

// getLocalDayKey/getNextSevenDays/parseDayKey/formatWeekRange now live in
// lib/week-days.ts (a pure, DB-free module, so the date math itself can be
// unit-tested without expo-sqlite) — re-exported here so every existing
// import of this file keeps working unchanged.
export { getLocalDayKey, getNextSevenDays };

export function isFutureWeekDay(dayKey: string) {
  const validDayKeys = new Set(getNextSevenDays().map((day) => day.dayKey));
  return validDayKeys.has(dayKey);
}

function normalizeWeekPlannedOutfit(item: WeekPlannedOutfit): WeekPlannedOutfit {
  // A sketch that is not ready yet has no stable URL to build — keep
  // whatever the row already had, exactly as before.
  if (item.recommendation.sketchStatus !== 'ready') {
    return {
      ...item,
      recommendation: {
        ...stripLegacySketchImageData(item.recommendation),
        sketchImageUrl: item.recommendation.sketchImageUrl ?? null,
      },
    };
  }

  // R4-D: resolveSavedSketchImageUrl prefers a stored local sketch over the
  // backend tier-sketch URL, so a read heals a row whose stored JSON still
  // carries a local pointer (sketchImagePath, or a file:// sketchImageUrl)
  // that an earlier assign overwrote with the backend URL.
  const resolved = resolveSavedSketchImageUrl(
    item.recommendation,
    item.requestId,
    item.recommendation.tier,
    imageUriFor,
  );

  return {
    ...item,
    recommendation: {
      ...stripLegacySketchImageData(item.recommendation),
      sketchImageUrl: resolved.sketchImageUrl,
      sketchImagePath: resolved.sketchImagePath,
    },
  };
}

function toFrontend(row: WeekPlanItemRow): WeekPlannedOutfit {
  return normalizeWeekPlannedOutfit({
    dayKey: row.dayKey,
    dayLabel: row.dayLabel,
    requestId: row.requestId,
    assignedAt: row.assignedAt.toISOString(),
    input: row.input as CreateLookInput,
    recommendation: row.recommendation as LookRecommendation,
  });
}


export async function loadWeekPlan(): Promise<WeekPlannedOutfit[]> {
  const rows = await getWeekPlanItemsBySource(SOURCE, db);

  // Housekeeping prune, not a user action -- matches the old AsyncStorage
  // behavior of silently persisting the pruned list back on every load.
  // Scoped to THIS source only: a full-table prune would also delete any
  // in-window closet-only row this call never touched.
  const staleDayKeys = rows.map((row) => row.dayKey).filter((dayKey) => !isFutureWeekDay(dayKey));
  for (const dayKey of staleDayKeys) {
    await removeWeekPlanItemByDayKey(dayKey, db);
  }

  return rows
    .map(toFrontend)
    .filter((item) => isFutureWeekDay(item.dayKey))
    .sort((left, right) => left.dayKey.localeCompare(right.dayKey));
}

export async function assignOutfitToWeekDay(
  dayKey: string,
  dayLabel: string,
  input: CreateLookInput,
  recommendation: LookRecommendation,
  requestId: string
) {
  const nextItem = normalizeWeekPlannedOutfit({
    dayKey,
    dayLabel,
    requestId,
    assignedAt: new Date().toISOString(),
    input,
    recommendation,
  });

  await upsertWeekPlanItemForDay(
    {
      id: randomUuid(),
      dayKey,
      dayLabel,
      source: SOURCE,
      requestId,
      input,
      recommendation: nextItem.recommendation,
      assignedAt: new Date(nextItem.assignedAt),
      deletedAt: null,
    },
    db,
  );

  return nextItem;
}

export async function removeWeekPlan(dayKey: string) {
  await removeWeekPlanItemByDayKey(dayKey, db);
  return loadWeekPlan();
}

/**
 * Bulk-persists an already-loaded, already-mutated list -- used only for
 * useWeekPlan.ts's "refresh each outfit's latest sketch/recommendation"
 * background refresh, not for any reconciliation/cloud-pull purpose (that
 * whole pattern is gone, see this file's header comment).
 */
export async function replaceWeekPlan(items: WeekPlannedOutfit[]) {
  const normalized = items.map(normalizeWeekPlannedOutfit).filter((item) => isFutureWeekDay(item.dayKey));
  for (const item of normalized) {
    await upsertWeekPlanItemForDay(
      {
        id: randomUuid(),
        dayKey: item.dayKey,
        dayLabel: item.dayLabel,
        source: SOURCE,
        requestId: item.requestId,
        input: item.input,
        recommendation: item.recommendation,
        assignedAt: new Date(item.assignedAt),
        deletedAt: null,
      },
      db,
    );
  }
  return normalized;
}
