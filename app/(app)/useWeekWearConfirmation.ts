import { useEffect, useState } from 'react';
import { router } from 'expo-router';

import { anchorClosetItemIdFrom, buildLabeledPieces } from '@/components/cards/look-result-card-helpers';
import { db } from '@/lib/db/client';
import { closetService } from '@/services/closet';
import { loadAppSettings } from '@/lib/app-settings-storage';
import {
  confirmPlannedDay,
  declinePlannedDay,
  isFastPathEligible,
  buildUnchangedWearItems,
  buildPiecesFromWearEvent,
} from '@/lib/wear-tracking/week-wear-confirmation';
import { listWearEventsForDate } from '@/lib/wear-tracking/wear-service';
import { evaluateCareAfterWear } from '@/lib/garment-care/care-service';
import { useToast } from '@/components/ui/toast-provider';
import type { LabeledPiece } from '@/lib/outfit-piece-display';
import type { ClosetWeekPlanItem } from '@/lib/closet-outfit-storage';
import type { ClosetItem } from '@/types/closet';
import type { WeekPlannedOutfit } from '@/types/style';

export type WeekChecklistTarget = {
  dayLabel: string;
  dayKey: string;
  /** Project Rotation Package 6, Workstream D — the day's current plan identity (requestId, or outfit.id for closet-only days), threaded through so a later refreshConfirmedDates call can distinguish a stale confirmation from a current one. */
  requestId: string;
  outfitLabel: string;
  pieces: LabeledPiece[];
};

/**
 * Project Rotation Package 5, Workstream A — orchestrates Week's own
 * "Did you wear this?" fast path and exception-path checklist. Loads the
 * closet pool once (needed for AI-recommended days' real piece
 * matching — closet-only days already carry real ClosetItems, no
 * matching needed there). `refreshConfirmedDates` is `useWeekPlan`'s own
 * export, called after any successful confirm/undo so the row flips
 * state immediately without waiting for the next focus.
 *
 * Daily Cycle package extended this with: declining a day ("No, I didn't
 * wear this"), reopening an already-resolved day to correct it (prefilled
 * with what was ACTUALLY logged, not the original plan), and connecting a
 * successful confirmation to care-task evaluation + a success toast.
 */
export function useWeekWearConfirmation(refreshConfirmedDates: (days: { dayKey: string; requestId: string }[]) => Promise<void>) {
  const [closetPool, setClosetPool] = useState<ClosetItem[]>([]);
  const [checklistTarget, setChecklistTarget] = useState<WeekChecklistTarget | null>(null);
  const [confirmingDayKey, setConfirmingDayKey] = useState<string | null>(null);
  const { showToast } = useToast();

  useEffect(() => {
    void closetService.getItems().then((response) => {
      if (response.success && response.data) setClosetPool(response.data.items);
    });
  }, []);

  function buildAiDayPieces(assignment: WeekPlannedOutfit): LabeledPiece[] {
    const anchorUploadedImage = assignment.input?.uploadedAnchorImage ?? null;
    const anchorClosetItemId = anchorClosetItemIdFrom(anchorUploadedImage);
    return buildLabeledPieces(assignment.recommendation, closetPool, undefined, assignment.input?.anchorItemDescription, anchorClosetItemId);
  }

  function buildClosetDayPieces(assignment: ClosetWeekPlanItem): LabeledPiece[] {
    return assignment.outfit.items.map((item) => ({ label: item.category || 'Piece', value: item.title, matchedClosetItem: item, confidencePercent: 100 }));
  }

  /** Shared tail of every successful confirmPlannedDay call: evaluate care thresholds for exactly the garments just worn, refresh the day's resolved state, and show one concise success toast. */
  async function afterConfirm(dayKey: string, requestId: string, items: { closetItemId: string }[]) {
    const settings = await loadAppSettings();
    const needingCare = await evaluateCareAfterWear(items.map((i) => i.closetItemId), db, { dressShirtMandatoryPressing: settings.dressShirtMandatoryPressing });
    await refreshConfirmedDates([{ dayKey, requestId }]);
    showToast(
      needingCare.length > 0
        ? `Outfit logged · ${needingCare.length} piece${needingCare.length === 1 ? '' : 's'} need${needingCare.length === 1 ? 's' : ''} care`
        : 'Outfit logged',
      'success',
      needingCare.length > 0 ? { label: 'Open Care', onPress: () => router.push('/care-dashboard' as never) } : undefined,
    );
  }

  async function confirmAiDayUnchanged(assignment: WeekPlannedOutfit) {
    setConfirmingDayKey(assignment.dayKey);
    try {
      const pieces = buildAiDayPieces(assignment);
      const items = buildUnchangedWearItems(pieces);
      await confirmPlannedDay({ dayKey: assignment.dayKey, outfitLabel: assignment.recommendation.title, items }, db);
      await afterConfirm(assignment.dayKey, assignment.requestId, items);
    } finally {
      setConfirmingDayKey(null);
    }
  }

  async function confirmClosetDayUnchanged(assignment: ClosetWeekPlanItem) {
    setConfirmingDayKey(assignment.dayKey);
    try {
      const pieces = buildClosetDayPieces(assignment);
      const items = buildUnchangedWearItems(pieces);
      await confirmPlannedDay({ dayKey: assignment.dayKey, outfitLabel: assignment.outfit.title, items }, db);
      await afterConfirm(assignment.dayKey, assignment.outfit.id, items);
    } finally {
      setConfirmingDayKey(null);
    }
  }

  /** "No, I didn't wear this" for a day whose fast-path/checklist choice hasn't been made yet (Week's own inline decision sheet). */
  async function declineDay(dayKey: string, requestId: string) {
    setConfirmingDayKey(dayKey);
    try {
      await declinePlannedDay(dayKey, db);
      await refreshConfirmedDates([{ dayKey, requestId }]);
    } finally {
      setConfirmingDayKey(null);
    }
  }

  function openAiDayChecklist(assignment: WeekPlannedOutfit) {
    setChecklistTarget({ dayLabel: assignment.dayLabel, dayKey: assignment.dayKey, requestId: assignment.requestId, outfitLabel: assignment.recommendation.title, pieces: buildAiDayPieces(assignment) });
  }

  function openClosetDayChecklist(assignment: ClosetWeekPlanItem) {
    setChecklistTarget({ dayLabel: assignment.dayLabel, dayKey: assignment.dayKey, requestId: assignment.outfit.id, outfitLabel: assignment.outfit.title, pieces: buildClosetDayPieces(assignment) });
  }

  /**
   * Reopens an ALREADY-CONFIRMED day's checklist to correct it — prefilled
   * with what was actually logged (buildPiecesFromWearEvent), never the
   * original plan, since the user may already have substituted pieces the
   * first time through. A day that was confirmed but whose wear event has
   * since gone missing (shouldn't normally happen) falls back to the
   * plan's own pieces rather than failing silently.
   */
  async function reopenConfirmedAiDay(assignment: WeekPlannedOutfit) {
    const events = await listWearEventsForDate(assignment.dayKey, db);
    const loggedEvent = events.find((e) => e.sourceType === 'planned');
    const pieces = loggedEvent ? buildPiecesFromWearEvent(loggedEvent, closetPool) : buildAiDayPieces(assignment);
    setChecklistTarget({ dayLabel: assignment.dayLabel, dayKey: assignment.dayKey, requestId: assignment.requestId, outfitLabel: assignment.recommendation.title, pieces });
  }

  async function reopenConfirmedClosetDay(assignment: ClosetWeekPlanItem) {
    const events = await listWearEventsForDate(assignment.dayKey, db);
    const loggedEvent = events.find((e) => e.sourceType === 'planned');
    const pieces = loggedEvent ? buildPiecesFromWearEvent(loggedEvent, closetPool) : buildClosetDayPieces(assignment);
    setChecklistTarget({ dayLabel: assignment.dayLabel, dayKey: assignment.dayKey, requestId: assignment.outfit.id, outfitLabel: assignment.outfit.title, pieces });
  }

  async function submitChecklist(items: { closetItemId: string; role: string; wasPlanned: boolean }[]) {
    if (!checklistTarget) return;
    await confirmPlannedDay({ dayKey: checklistTarget.dayKey, outfitLabel: checklistTarget.outfitLabel, items }, db);
    await afterConfirm(checklistTarget.dayKey, checklistTarget.requestId, items);
  }

  /** The fast-path gate: every piece in the day's outfit already has a confidently resolved closet identity. Closet-only days are always eligible by construction. */
  function isDayFastPathEligible(pieces: LabeledPiece[]): boolean {
    return isFastPathEligible(pieces);
  }

  return {
    closetPool,
    checklistTarget,
    setChecklistTarget,
    confirmingDayKey,
    buildAiDayPieces,
    buildClosetDayPieces,
    confirmAiDayUnchanged,
    confirmClosetDayUnchanged,
    declineDay,
    openAiDayChecklist,
    openClosetDayChecklist,
    reopenConfirmedAiDay,
    reopenConfirmedClosetDay,
    submitChecklist,
    isDayFastPathEligible,
  };
}
