import { useEffect, useState } from 'react';

import { anchorClosetItemIdFrom, buildLabeledPieces } from '@/components/cards/look-result-card-helpers';
import { db } from '@/lib/db/client';
import { closetService } from '@/services/closet';
import { confirmPlannedDay, isFastPathEligible, buildUnchangedWearItems } from '@/lib/wear-tracking/week-wear-confirmation';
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
 */
export function useWeekWearConfirmation(refreshConfirmedDates: (days: { dayKey: string; requestId: string }[]) => Promise<void>) {
  const [closetPool, setClosetPool] = useState<ClosetItem[]>([]);
  const [checklistTarget, setChecklistTarget] = useState<WeekChecklistTarget | null>(null);
  const [confirmingDayKey, setConfirmingDayKey] = useState<string | null>(null);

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

  async function confirmAiDayUnchanged(assignment: WeekPlannedOutfit) {
    setConfirmingDayKey(assignment.dayKey);
    try {
      const pieces = buildAiDayPieces(assignment);
      await confirmPlannedDay({ dayKey: assignment.dayKey, outfitLabel: assignment.recommendation.title, items: buildUnchangedWearItems(pieces) }, db);
      await refreshConfirmedDates([{ dayKey: assignment.dayKey, requestId: assignment.requestId }]);
    } finally {
      setConfirmingDayKey(null);
    }
  }

  async function confirmClosetDayUnchanged(assignment: ClosetWeekPlanItem) {
    setConfirmingDayKey(assignment.dayKey);
    try {
      const pieces = buildClosetDayPieces(assignment);
      await confirmPlannedDay({ dayKey: assignment.dayKey, outfitLabel: assignment.outfit.title, items: buildUnchangedWearItems(pieces) }, db);
      await refreshConfirmedDates([{ dayKey: assignment.dayKey, requestId: assignment.outfit.id }]);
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

  async function submitChecklist(items: { closetItemId: string; role: string; wasPlanned: boolean }[]) {
    if (!checklistTarget) return;
    await confirmPlannedDay({ dayKey: checklistTarget.dayKey, outfitLabel: checklistTarget.outfitLabel, items }, db);
    await refreshConfirmedDates([{ dayKey: checklistTarget.dayKey, requestId: checklistTarget.requestId }]);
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
    openAiDayChecklist,
    openClosetDayChecklist,
    submitChecklist,
    isDayFastPathEligible,
  };
}
