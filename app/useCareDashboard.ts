import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { db } from '@/lib/db/client';
import { closetService } from '@/services/closet';
import { loadAppSettings } from '@/lib/app-settings-storage';
import { ensureCareBatchesReconciliation } from '@/domain/care/care-batches-reconcile';
import {
  needsCare,
  getCareTaskHistory,
  completeCareTask,
  cancelCareTask,
  postponeCareTask,
  skipOptionalCareStep,
  correctCareTaskCompletion,
  queueCareTask,
  getBatchesNeedingRollup,
} from '@/lib/garment-care/care-service';
import { getCareTasksByStatus, type CareTaskRow } from '@/lib/db/repositories/care-tasks.repository';
import {
  resolveGarmentGroupForCategory, getEffectiveCareProfile, resolveEffectiveCareMethod,
  isAccessoryGarmentGroup, isPrimaryCareStepMandatory, type CareMethod,
} from '@/domain/closet/garment-care-defaults';
import { resolveDetailedAvailability, type DetailedAvailabilityState } from '@/domain/closet/garment-availability';
import { AVAILABILITY_CAPTIONS } from '@/lib/garment-care/availability-captions';
import { getLocalDayKey } from '@/lib/week-days';
import type { ProfessionalCareBatchRow } from '@/lib/db/repositories/professional-care-batches.repository';
import type { ClosetItem } from '@/types/closet';

export type CareDashboardNeedsAttentionRow = { item: ClosetItem; captionLine: string; effectiveMethod: CareMethod };
export type CareDashboardActiveTaskRow = { task: CareTaskRow; item: ClosetItem };
/** Project Swiss ER07 (Round 3) — a garment currently away for professional care (sent-out/awaiting pickup/expected or overdue return), distinct from "Needs attention" (a home-or-professional care STEP is due) and from "Active care" (a care task already exists). */
export type CareDashboardAwayRow = { item: ClosetItem; state: DetailedAvailabilityState; captionLine: string };

const AWAY_STATES: readonly DetailedAvailabilityState[] = ['awaiting-professional-care', 'sent-out', 'expected-return', 'delayed-return'];

/**
 * Project Rotation Package 5, Workstream B — Care dashboard data/actions.
 * "Needs attention" = garments where needsCare() is true but no active
 * task exists yet (accessories excluded from this automatic grouping per
 * Package 3's isAccessoryGarmentGroup, though a manual queueCareTask
 * call from this same screen is never blocked by it). "Active care" =
 * every queued/in-progress task across the whole closet, regardless of
 * category.
 */
export function useCareDashboard() {
  const [isLoading, setIsLoading] = useState(true);
  const [needsAttention, setNeedsAttention] = useState<CareDashboardNeedsAttentionRow[]>([]);
  const [activeTasks, setActiveTasks] = useState<CareDashboardActiveTaskRow[]>([]);
  const [pendingBatches, setPendingBatches] = useState<ProfessionalCareBatchRow[]>([]);
  const [awayForCare, setAwayForCare] = useState<CareDashboardAwayRow[]>([]);
  // Project Swiss ER07 (Round 3) — the full closet, for the top-level "Add
  // to care" picker (any garment, not just ones already flagged).
  const [allItems, setAllItems] = useState<ClosetItem[]>([]);
  const [dressShirtMandatoryPressing, setDressShirtMandatoryPressing] = useState(false);

  const load = useCallback(() => {
    let isMounted = true;
    void (async () => {
      setIsLoading(true);
      try {
        const settings = await loadAppSettings();
        void ensureCareBatchesReconciliation(db, { autoAssumeReturn: settings.careServiceAutoAssumeReturn }); // care-screen focus refresh, per Workstream G
        const [itemsResponse, queued, inProgress, batches] = await Promise.all([
          closetService.getItems(),
          getCareTasksByStatus('queued', db),
          getCareTasksByStatus('in-progress', db),
          getBatchesNeedingRollup(db),
        ]);
        const items = itemsResponse.success && itemsResponse.data ? itemsResponse.data.items : [];
        const itemsById = new Map(items.map((i) => [i.id, i]));

        const activeTaskRows = [...queued, ...inProgress]
          .map((task) => ({ task, item: itemsById.get(task.closetItemId) }))
          .filter((row): row is CareDashboardActiveTaskRow => Boolean(row.item));
        const activeItemIds = new Set(activeTaskRows.map((r) => r.item.id));

        const attentionRows: CareDashboardNeedsAttentionRow[] = [];
        for (const item of items) {
          if (activeItemIds.has(item.id)) continue;
          const group = resolveGarmentGroupForCategory(item.category);
          if (isAccessoryGarmentGroup(group)) continue;
          if (!(await needsCare(item.id, db))) continue;
          const profile = getEffectiveCareProfile(group, { dressShirtMandatoryPressing: settings.dressShirtMandatoryPressing });
          const effectiveMethod = resolveEffectiveCareMethod(profile, (item.careMethodOverride as CareMethod | null) ?? null);
          attentionRows.push({ item, effectiveMethod, captionLine: `${item.wearsSinceClean ?? 0} wears since last clean — due for care` });
        }

        // Project Swiss ER07 (Round 3): "Away for professional care" —
        // distinct from "Needs attention" (a care step is due) and
        // "Active care" (a task already exists) — a garment currently
        // sent out, awaiting pickup, or overdue, per the same
        // resolveDetailedAvailability every per-item caption in the app
        // already uses (WearAndCareSection.tsx), not a second computation.
        const todayDayKey = getLocalDayKey(new Date());
        const awayRows: CareDashboardAwayRow[] = [];
        for (const item of items) {
          const group = resolveGarmentGroupForCategory(item.category);
          const profile = getEffectiveCareProfile(group, { dressShirtMandatoryPressing: settings.dressShirtMandatoryPressing });
          const availability = resolveDetailedAvailability(
            {
              availabilityStatus: item.availabilityStatus,
              expectedAvailableAt: item.expectedAvailableAt,
              manualAvailabilityOverride: item.manualAvailabilityOverride,
              wearsSinceClean: item.wearsSinceClean,
              lastWornAt: item.lastWornAt,
              lastCleanedAt: item.lastCleanedAt,
              effectiveWearsBeforeClean: item.wearsBeforeCleanOverride ?? profile.defaultWearsBeforeClean,
              primaryCareStepMandatory: isPrimaryCareStepMandatory(profile),
            },
            todayDayKey,
          );
          if (!AWAY_STATES.includes(availability.state)) continue;
          awayRows.push({
            item,
            state: availability.state,
            captionLine: AVAILABILITY_CAPTIONS[availability.state]?.(availability.expectedAvailableAt) ?? '',
          });
        }

        if (isMounted) {
          setNeedsAttention(attentionRows);
          setActiveTasks(activeTaskRows);
          setPendingBatches(batches);
          setAwayForCare(awayRows);
          setAllItems(items);
          setDressShirtMandatoryPressing(Boolean(settings.dressShirtMandatoryPressing));
          setIsLoading(false);
        }
      } catch {
        if (isMounted) setIsLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  useFocusEffect(load);

  async function handleComplete(taskId: string) {
    await completeCareTask(taskId, db);
    load();
  }
  async function handleSkip(taskId: string) {
    await skipOptionalCareStep(taskId, db);
    load();
  }
  async function handlePostpone(taskId: string) {
    await postponeCareTask(taskId, db);
    load();
  }
  async function handleCancel(taskId: string) {
    await cancelCareTask(taskId, db);
    load();
  }
  async function handleCorrectCompletion(taskId: string) {
    await correctCareTaskCompletion(taskId, db);
    load();
  }
  async function handleAddToCare(closetItemId: string, taskType: CareMethod) {
    await queueCareTask(closetItemId, taskType, db);
    load();
  }
  async function getHistory(closetItemId: string) {
    return getCareTaskHistory(closetItemId, db);
  }

  /**
   * Project Swiss ER07 (Round 3) — the same effective-care-method
   * resolution the "Needs attention" rows already use, exposed for the
   * top-level "Add to care" picker (any garment, not just a flagged one).
   */
  function resolveMethodForItem(item: ClosetItem): CareMethod {
    const group = resolveGarmentGroupForCategory(item.category);
    const profile = getEffectiveCareProfile(group, { dressShirtMandatoryPressing });
    return resolveEffectiveCareMethod(profile, (item.careMethodOverride as CareMethod | null) ?? null);
  }

  return {
    isLoading,
    needsAttention,
    activeTasks,
    pendingBatches,
    awayForCare,
    allItems,
    refresh: load,
    handleComplete,
    handleSkip,
    handlePostpone,
    handleCancel,
    handleCorrectCompletion,
    handleAddToCare,
    getHistory,
    resolveMethodForItem,
  };
}
