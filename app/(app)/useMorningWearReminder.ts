import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { anchorClosetItemIdFrom, buildLabeledPieces } from '@/components/cards/look-result-card-helpers';
import type { GeneratedSketchStatus } from '@/components/generated/GeneratedSketchPanel';
import { db } from '@/lib/db/client';
import { closetService } from '@/services/closet';
import { loadAppSettings, saveAppSettings } from '@/lib/app-settings-storage';
import { loadWeekPlan } from '@/lib/week-plan-storage';
import { loadClosetWeekPlan } from '@/lib/closet-outfit-storage';
import { getYesterdayDayKey } from '@/lib/week-days';
import {
  confirmPlannedDay,
  declinePlannedDay,
  hasLoggedWearForDate,
  isDayDeclined,
} from '@/lib/wear-tracking/week-wear-confirmation';
import { shouldShowMorningReminder } from '@/lib/wear-tracking/morning-reminder';
import { evaluateCareAfterWear } from '@/lib/garment-care/care-service';
import { useToast } from '@/components/ui/toast-provider';
import { buildOutfitHeadline, formatTierLabel } from '@/lib/outfit-utils';
import type { LabeledPiece } from '@/lib/outfit-piece-display';
import type { ClosetItem } from '@/types/closet';

export type MorningReminderTarget = {
  dayKey: string;
  requestId: string;
  outfitTitle: string;
  sketchStatus?: GeneratedSketchStatus;
  sketchImageUrl?: string | null;
  pieces: LabeledPiece[];
};

/**
 * Project Rotation — Daily Cycle package, §4+5. Evaluates ONLY whether
 * yesterday's planned outfit is still unresolved and eligible to surface —
 * it deliberately knows nothing about whether it's SAFE to present right
 * now (another modal, the immersive viewer, active generation). That
 * decision belongs to the caller (HomeScreen), which renders the returned
 * `target` into a sheet only when nothing else is in the way — keeping
 * this hook a pure "what should the reminder say" data source, re-evaluated
 * fresh on every Home focus and every foreground resume while Home is the
 * focused screen (an AppState listener registered only via useFocusEffect,
 * so a background tab's Home instance never evaluates or shows anything).
 *
 * "Never display a reminder for an outfit already confirmed as worn or not
 * worn" and "never display multiple copies" both fall out of the same
 * mechanism: every evaluation reads the real wear/decline state and the
 * persisted dismissal fresh, so a resolved or already-dismissed day simply
 * never produces a target, regardless of how many times this re-runs.
 */
export function useMorningWearReminder() {
  const [target, setTarget] = useState<MorningReminderTarget | null>(null);
  const [closetPool, setClosetPool] = useState<ClosetItem[]>([]);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const { showToast } = useToast();

  const evaluate = useCallback(async () => {
    const now = new Date();
    const yesterdayKey = getYesterdayDayKey(now);

    const [weekPlan, closetWeekPlan, settings, closetResponse] = await Promise.all([
      loadWeekPlan(),
      loadClosetWeekPlan(),
      loadAppSettings(),
      closetService.getItems(),
    ]);
    const pool = closetResponse.success && closetResponse.data ? closetResponse.data.items : [];
    setClosetPool(pool);

    const aiAssignment = weekPlan.find((item) => item.dayKey === yesterdayKey);
    const closetAssignment = !aiAssignment ? closetWeekPlan.find((item) => item.dayKey === yesterdayKey) : undefined;
    const hasPlan = Boolean(aiAssignment || closetAssignment);
    const requestId = aiAssignment ? aiAssignment.requestId : (closetAssignment?.outfit.id ?? '');

    let isResolved = false;
    if (hasPlan) {
      const [confirmed, declined] = await Promise.all([
        hasLoggedWearForDate(yesterdayKey, requestId, db),
        isDayDeclined(yesterdayKey, requestId, db),
      ]);
      isResolved = confirmed || declined;
    }

    const eligible = shouldShowMorningReminder({
      now,
      yesterdayKey,
      hasPlan,
      isResolved,
      dismissal: settings.morningWearReminderDismissal ?? null,
    });

    if (!eligible) {
      setTarget(null);
      return;
    }

    if (aiAssignment) {
      const anchorUploadedImage = aiAssignment.input?.uploadedAnchorImage ?? null;
      const anchorClosetItemId = anchorClosetItemIdFrom(anchorUploadedImage);
      const pieces = buildLabeledPieces(aiAssignment.recommendation, pool, undefined, aiAssignment.input?.anchorItemDescription, anchorClosetItemId);
      setTarget({
        dayKey: yesterdayKey,
        requestId,
        outfitTitle: buildOutfitHeadline(aiAssignment.recommendation),
        sketchStatus: aiAssignment.recommendation.sketchStatus,
        sketchImageUrl: aiAssignment.recommendation.sketchImageUrl,
        pieces,
      });
    } else if (closetAssignment) {
      const pieces: LabeledPiece[] = closetAssignment.outfit.items.map((item) => ({ label: item.category || 'Piece', value: item.title, matchedClosetItem: item, confidencePercent: 100 }));
      setTarget({
        dayKey: yesterdayKey,
        requestId,
        outfitTitle: closetAssignment.outfit.title,
        sketchStatus: closetAssignment.outfit.sketchStatus,
        sketchImageUrl: closetAssignment.outfit.sketchImageUrl,
        pieces,
      });
    } else {
      setTarget(null);
    }
  }, []);

  // Evaluate once whenever Home gains focus (covers cold launch landing on
  // Home, and switching back into the Home tab) — and, only while Home
  // stays focused, also on every AppState 'active' transition (foreground
  // resume). The listener is torn down on blur so a background Home
  // instance never evaluates or shows anything while another tab/screen
  // is what the user is actually looking at.
  useFocusEffect(
    useCallback(() => {
      void evaluate();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') void evaluate();
      });
      return () => subscription.remove();
    }, [evaluate]),
  );

  /** "Yes, I wore it" — per the brief, this always opens the full checklist (never a silent one-tap confirm for a retrospective day), prepopulated with yesterday's planned pieces so the user can confirm or substitute what was actually worn. */
  function openYesChecklist() {
    setChecklistOpen(true);
  }

  async function submitChecklist(items: { closetItemId: string; role: string; wasPlanned: boolean }[]) {
    if (!target) return;
    await confirmPlannedDay({ dayKey: target.dayKey, outfitLabel: target.outfitTitle, items }, db);
    await afterLog(items.map((i) => i.closetItemId));
  }

  async function afterLog(closetItemIds: string[]) {
    const settings = await loadAppSettings();
    const needingCare = await evaluateCareAfterWear(closetItemIds, db, { dressShirtMandatoryPressing: settings.dressShirtMandatoryPressing });
    showToast(
      needingCare.length > 0
        ? `Outfit logged · ${needingCare.length} piece${needingCare.length === 1 ? '' : 's'} need${needingCare.length === 1 ? 's' : ''} care`
        : 'Outfit logged',
      'success',
      needingCare.length > 0 ? { label: 'Open Care', onPress: () => router.push('/care-dashboard' as never) } : undefined,
    );
    setChecklistOpen(false);
    setTarget(null);
  }

  /** "No, I didn't" — never a wear event, never a care task; the original plan stays exactly as it was. */
  async function recordNo() {
    if (!target) return;
    await declinePlannedDay(target.dayKey, db);
    setTarget(null);
  }

  /** "Not now" — dismisses without recording any outcome. Persisted so the SAME yesterday doesn't re-interrupt again this morning; Week's own inline "Did you wear this?" row stays available regardless. */
  async function dismissNotNow() {
    if (!target) return;
    await saveAppSettings({ morningWearReminderDismissal: { dayKey: target.dayKey } });
    setTarget(null);
  }

  return {
    target,
    closetPool,
    checklistOpen,
    closeChecklist: () => setChecklistOpen(false),
    openYesChecklist,
    submitChecklist,
    recordNo,
    dismissNotNow,
    formatTierLabel,
  };
}
