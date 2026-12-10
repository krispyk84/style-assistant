// Local-first migration: favourited/week-planned outfits from "Generate 5
// Outfits" (closet-only generation) now live in the SAME lib/db tables as
// lib/saved-outfits-storage.ts / lib/week-plan-storage.ts
// (savedOutfits/weekPlanItems), distinguished by source='closet-only' --
// this file keeps its exact public function names/signatures so every
// existing call site (useGenerateOutfitsResults.ts, useFavouritesData.ts,
// useWeekPlan.ts, useWeekPlanActions.ts) needed zero changes beyond this
// file's own internals.
//
// Deliberately NOT layered onto saved-outfits-storage.ts/week-plan-storage.ts's
// OWN exported functions (even though they share a table) -- those
// reconstruct a "stable" sketch URL from requestId+tier via the (still
// backend-dependent) tier-sketch route on every load, which would silently
// replace a closet outfit's real (already-durable, DB-backed local file)
// sketch URL with a broken one. Closet-generated sketches never need that
// reconstruction.
//
// The old dual-write/reconciliation machinery (markActive/markDeleted, the
// fire-and-forget reconcileClosetOutfitFavourites()/reconcileClosetOutfitWeekPlan()
// triggers, the "reconciliation-only" single-record helpers) is gone -- this
// database IS the source of truth now, there is no remote copy left to
// reconcile against for this domain (see lib/db/schema.ts's header comment,
// point #4).

import { db } from '@/lib/db/client';
import {
  getSavedOutfitsBySource,
  upsertSavedOutfit,
  softDeleteSavedOutfit,
} from '@/lib/db/repositories/saved-outfits.repository';
import {
  getWeekPlanItemsBySource,
  upsertWeekPlanItemForDay,
  removeWeekPlanItemByDayKey,
} from '@/lib/db/repositories/week-plan-items.repository';
import { randomUuid } from '@/lib/uuid';
import { isFutureWeekDay } from '@/lib/week-plan-storage';
import type { ClosetGeneratedOutfit } from '@/types/api';
import type { LookTierSlug } from '@/types/look-request';

export type SavedClosetOutfit = {
  id: string;
  formality: LookTierSlug;
  outfit: ClosetGeneratedOutfit;
  savedAt: string;
};

export type ClosetWeekPlanItem = {
  dayKey: string;
  dayLabel: string;
  formality: LookTierSlug;
  outfit: ClosetGeneratedOutfit;
  assignedAt: string;
};

const SOURCE = 'closet-only';

export { isFutureWeekDay };

// ── Favourites ───────────────────────────────────────────────────────────────

export async function loadSavedClosetOutfits(): Promise<SavedClosetOutfit[]> {
  const rows = await getSavedOutfitsBySource(SOURCE, db);
  return rows.map((row) => ({
    id: row.id,
    formality: (row.input as { formality: LookTierSlug }).formality,
    outfit: row.recommendation as ClosetGeneratedOutfit,
    savedAt: row.savedAt.toISOString(),
  }));
}

export async function saveClosetOutfitToFavourites(formality: LookTierSlug, outfit: ClosetGeneratedOutfit) {
  const id = outfit.id;
  const now = new Date();
  await upsertSavedOutfit(
    { id, requestId: id, source: SOURCE, input: { formality }, recommendation: outfit, savedAt: now, deletedAt: null },
    db,
  );
  return { id, formality, outfit, savedAt: now.toISOString() };
}

export async function deleteSavedClosetOutfit(id: string) {
  await softDeleteSavedOutfit(id, db);
  return loadSavedClosetOutfits();
}

// ── Week plan ────────────────────────────────────────────────────────────────

export async function loadClosetWeekPlan(): Promise<ClosetWeekPlanItem[]> {
  const rows = await getWeekPlanItemsBySource(SOURCE, db);

  // Housekeeping prune, not a user action -- same rolling-window pattern as
  // week-plan-storage.ts's loadWeekPlan, scoped to this source only.
  const staleDayKeys = rows.map((row) => row.dayKey).filter((dayKey) => !isFutureWeekDay(dayKey));
  for (const dayKey of staleDayKeys) {
    await removeWeekPlanItemByDayKey(dayKey, db);
  }

  return rows
    .filter((row) => isFutureWeekDay(row.dayKey))
    .map((row) => ({
      dayKey: row.dayKey,
      dayLabel: row.dayLabel,
      formality: (row.input as { formality: LookTierSlug }).formality,
      outfit: row.recommendation as ClosetGeneratedOutfit,
      assignedAt: row.assignedAt.toISOString(),
    }))
    .sort((left, right) => left.dayKey.localeCompare(right.dayKey));
}

export async function assignClosetOutfitToWeekDay(
  dayKey: string,
  dayLabel: string,
  formality: LookTierSlug,
  outfit: ClosetGeneratedOutfit,
) {
  const now = new Date();
  await upsertWeekPlanItemForDay(
    {
      id: randomUuid(),
      dayKey,
      dayLabel,
      source: SOURCE,
      requestId: outfit.id,
      input: { formality },
      recommendation: outfit,
      assignedAt: now,
      deletedAt: null,
    },
    db,
  );
  return { dayKey, dayLabel, formality, outfit, assignedAt: now.toISOString() };
}

export async function removeClosetWeekPlanDay(dayKey: string) {
  await removeWeekPlanItemByDayKey(dayKey, db);
  return loadClosetWeekPlan();
}
