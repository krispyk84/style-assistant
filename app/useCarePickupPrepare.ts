import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { db } from '@/lib/db/client';
import { closetService } from '@/services/closet';
import { loadAppSettings } from '@/lib/app-settings-storage';
import { getLocalDayKey, isScheduledPickupDate, type CareServiceCadenceSchedule } from '@/lib/week-days';
import { getCareTasksByStatus, type CareTaskRow } from '@/lib/db/repositories/care-tasks.repository';
import { getProfessionalCareBatchesByStatuses, type ProfessionalCareBatchRow } from '@/lib/db/repositories/professional-care-batches.repository';
import {
  createDraftBatch,
  addGarmentToDraftBatch,
  removeGarmentFromDraftBatch,
  confirmBatchHandoff,
  needsCare,
} from '@/lib/garment-care/care-service';
import { resolveGarmentGroupForCategory, getEffectiveCareProfile, resolveEffectiveCareMethod, isAccessoryGarmentGroup, type CareMethod } from '@/domain/closet/garment-care-defaults';
import type { ClosetItem } from '@/types/closet';

/** The next date >= today that matches the configured schedule, within a 14-day lookahead — null if unconfigured or nothing found (should not happen for a real weekly/fortnightly cadence). */
function nextScheduledPickupDate(schedule: CareServiceCadenceSchedule, now: Date): string | null {
  for (let offset = 0; offset < 14; offset++) {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    const key = getLocalDayKey(d);
    if (isScheduledPickupDate(key, schedule)) return key;
  }
  return null;
}

export type CarePickupCandidateRow = { item: ClosetItem; effectiveMethod: CareMethod };
export type CarePickupDraftRow = { task: CareTaskRow; item: ClosetItem };

export function useCarePickupPrepare() {
  const [isLoading, setIsLoading] = useState(true);
  const [batch, setBatch] = useState<ProfessionalCareBatchRow | null>(null);
  const [draftRows, setDraftRows] = useState<CarePickupDraftRow[]>([]);
  const [candidateRows, setCandidateRows] = useState<CarePickupCandidateRow[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Project Rotation Package 6, Workstream E — an explicit, reversible
  // manual override for THIS handoff's expected return date, distinct
  // from the configured default offset/time (which still governs the
  // draft's own provisional placeholder and every future batch). Null
  // means "use the computed default" — never silently applied as a new
  // standing preference.
  const [manualReturnDateOverride, setManualReturnDateOverride] = useState<string | null>(null);
  // Loaded once per focus alongside everything else — confirmPickup needs
  // the CURRENT configured offset/time so the real committed handoff
  // matches what the draft's own placeholder already showed, rather than
  // silently falling back to confirmBatchHandoff's own hardcoded default.
  const [returnOffsetDays, setReturnOffsetDaysForBatch] = useState(4);
  const [returnTime, setReturnTimeForBatch] = useState('18:00');

  const load = useCallback(() => {
    let isMounted = true;
    void (async () => {
      setIsLoading(true);
      const [settings, itemsResponse, existingDrafts] = await Promise.all([
        loadAppSettings(),
        closetService.getItems(),
        getProfessionalCareBatchesByStatuses(['draft'], db),
      ]);
      let currentBatch = existingDrafts[0] ?? null;
      if (!currentBatch) {
        const pickupDate = settings.careServiceSchedule ? (nextScheduledPickupDate(settings.careServiceSchedule, new Date()) ?? getLocalDayKey(new Date())) : getLocalDayKey(new Date());
        currentBatch = await createDraftBatch({ pickupDate, returnOffsetDays: settings.careServiceReturnOffsetDays }, db);
      }

      const items = itemsResponse.success && itemsResponse.data ? itemsResponse.data.items : [];
      const itemsById = new Map(items.map((i) => [i.id, i]));
      const draftTasks = (await getCareTasksByStatus('queued', db)).filter((t) => t.professionalCareBatchId === currentBatch!.id);
      const draft = draftTasks.map((task) => ({ task, item: itemsById.get(task.closetItemId) })).filter((r): r is CarePickupDraftRow => Boolean(r.item));
      const draftItemIds = new Set(draft.map((r) => r.item.id));

      const candidates: CarePickupCandidateRow[] = [];
      for (const item of items) {
        if (draftItemIds.has(item.id)) continue;
        const group = resolveGarmentGroupForCategory(item.category);
        if (isAccessoryGarmentGroup(group)) continue;
        if (!(await needsCare(item.id, db))) continue;
        const profile = getEffectiveCareProfile(group, { dressShirtMandatoryPressing: settings.dressShirtMandatoryPressing });
        const effectiveMethod = resolveEffectiveCareMethod(profile, (item.careMethodOverride as CareMethod | null) ?? null);
        if (effectiveMethod === 'home-laundry' || effectiveMethod === 'home-steam' || effectiveMethod === 'none' || effectiveMethod === 'air-out') continue; // only professional-care methods belong in a pickup
        candidates.push({ item, effectiveMethod });
      }

      if (isMounted) {
        setBatch(currentBatch);
        setDraftRows(draft);
        setCandidateRows(candidates);
        setReturnOffsetDaysForBatch(settings.careServiceReturnOffsetDays ?? 4);
        setReturnTimeForBatch(settings.careServiceReturnTime ?? '18:00');
        setIsLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  useFocusEffect(load);

  async function addToDraft(row: CarePickupCandidateRow) {
    if (!batch) return;
    await addGarmentToDraftBatch(batch.id, row.item.id, row.effectiveMethod, db);
    load();
  }

  async function removeFromDraft(row: CarePickupDraftRow) {
    if (!batch) return;
    await removeGarmentFromDraftBatch(batch.id, row.task.id, db);
    load();
  }

  async function confirmPickup(): Promise<string | null> {
    if (!batch || draftRows.length === 0) return null;
    setIsSubmitting(true);
    try {
      const confirmed = await confirmBatchHandoff(batch.id, db, {
        returnOffsetDays,
        expectedReturnTime: returnTime,
        // An explicit manual override takes the real committed date out
        // of the offset/time computation entirely for THIS handoff only
        // — never a new standing default.
        ...(manualReturnDateOverride ? { expectedReturnDate: manualReturnDateOverride } : {}),
      });
      return confirmed.id;
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    isLoading,
    batch,
    draftRows,
    candidateRows,
    isSubmitting,
    addToDraft,
    removeFromDraft,
    confirmPickup,
    manualReturnDateOverride,
    setManualReturnDateOverride,
  };
}
