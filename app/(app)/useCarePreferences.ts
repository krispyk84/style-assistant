import { useEffect, useState } from 'react';

import { loadAppSettings, saveAppSettings } from '@/lib/app-settings-storage';
import { getLocalDayKey, isScheduledPickupDate, parseDayKey, type CareServiceCadenceSchedule } from '@/lib/week-days';

const WEEKDAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Next 8 upcoming dates that fall on `weekday` — the honest, no-invented-date way to let the user pick a real anchor without a full calendar widget. */
export function upcomingDatesForWeekday(weekday: number, now: Date = new Date()): string[] {
  const dates: string[] = [];
  for (let offset = 0; dates.length < 8 && offset < 60; offset++) {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    if (d.getDay() === weekday) dates.push(getLocalDayKey(d));
  }
  return dates;
}

/** "1 day" / "4 days" — the return-window options, same restrained, fixed-list approach as the anchor-date picker above rather than a free numeric input. */
export const RETURN_OFFSET_DAY_OPTIONS = [1, 2, 3, 4, 5, 7] as const;

export function formatReturnOffsetDays(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** A short, fixed list of common pickup return times — "HH:MM" (24-hour, as stored) paired with its 12-hour display label. */
export const RETURN_TIME_OPTIONS: readonly string[] = ['09:00', '12:00', '15:00', '18:00', '20:00'];

export function formatReturnTime(time: string): string {
  const [hourStr, minuteStr] = time.split(':');
  const hour = Number(hourStr);
  const minute = Number(minuteStr ?? 0);
  if (!Number.isFinite(hour)) return time;
  const period = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${period}`;
}

/**
 * Project Swiss ER07: one genuinely combined, human-readable sentence —
 * "Every other Monday, picked up and returned within 4 days by 6:00 PM." —
 * so Settings doesn't make the user mentally combine five separate rows
 * (pickup day, cadence, start date, return window, return time) themselves.
 * Pure display/formatting only: reads the same fields the rows above
 * already show, changes none of them, and returns null until a real
 * schedule exists (same "no fictional schedule" rule as everything else
 * here).
 */
export function buildCareScheduleSummary(params: {
  schedule: CareServiceCadenceSchedule | undefined;
  weekdayLabel: string | undefined;
  returnOffsetDays: number;
  returnTime: string;
}): string | null {
  if (!params.schedule || !params.weekdayLabel) return null;
  const cadenceWord = params.schedule.cadence === 'fortnightly' ? 'Every other' : 'Every';
  return `${cadenceWord} ${params.weekdayLabel}, picked up and returned within ${formatReturnOffsetDays(params.returnOffsetDays)} by ${formatReturnTime(params.returnTime)}.`;
}

/** Locale-formatted next-pickup date ("Monday, March 2") — replaces the raw "YYYY-MM-DD" dayKey the row used to show verbatim. */
export function formatNextPickupDate(dayKey: string): string {
  return parseDayKey(dayKey).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

/**
 * Project Rotation Package 5, Workstream E — care preferences, read/write
 * through app-settings-storage.ts. `careServiceSchedule` stays `undefined`
 * until the user has explicitly set BOTH a pickup weekday and a real
 * anchor date — never auto-created, never a fictional default
 * (ROTATION_DATA_MODEL.md §3 / the Package 3 authorization).
 */
export function useCarePreferences() {
  const [schedule, setSchedule] = useState<CareServiceCadenceSchedule | undefined>(undefined);
  const [dressShirtMandatoryPressing, setDressShirtMandatoryPressing] = useState(false);
  const [autoAssumeReturn, setAutoAssumeReturn] = useState(true);
  // Project Rotation Package 6, Workstream E — completing Package 5's
  // disclosed gap: these two preferences existed in app-settings-storage.ts
  // with sensible defaults since Package 3, but had no Settings UI to
  // actually configure them (createDraftBatch already reads
  // careServiceReturnOffsetDays for the draft's provisional placeholder;
  // confirmBatchHandoff — the call that establishes the REAL committed
  // return date — did not, until this pass; see useCarePickupPrepare.ts).
  const [returnOffsetDays, setReturnOffsetDaysState] = useState(4);
  const [returnTime, setReturnTimeState] = useState('18:00');
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    void loadAppSettings().then((settings) => {
      setSchedule(settings.careServiceSchedule);
      setDressShirtMandatoryPressing(Boolean(settings.dressShirtMandatoryPressing));
      setAutoAssumeReturn(settings.careServiceAutoAssumeReturn ?? true);
      setReturnOffsetDaysState(settings.careServiceReturnOffsetDays ?? 4);
      setReturnTimeState(settings.careServiceReturnTime ?? '18:00');
      setIsLoaded(true);
    });
  }, []);

  // Local (React) state is allowed to hold an in-progress, incomplete
  // selection (a weekday picked but no real anchor date yet) so the
  // Settings UI can walk the user through all three steps — ONLY the
  // persisted value (saveAppSettings) is gated on completeness, per "no
  // fictional schedule until a real weekday AND a real anchor date are
  // both set."
  async function setPickupWeekday(weekday: number) {
    // Changing the weekday invalidates any previously-set anchor date (it may no longer fall on the new weekday) — require the user to re-pick a real one, never silently shift it.
    const next: CareServiceCadenceSchedule = { cadence: schedule?.cadence ?? 'fortnightly', pickupWeekday: weekday, anchorDate: '' };
    setSchedule(next);
    await saveAppSettings({ careServiceSchedule: undefined });
    return next;
  }

  async function setCadence(cadence: 'weekly' | 'fortnightly') {
    if (!schedule) return;
    const next = { ...schedule, cadence };
    setSchedule(next);
    if (next.anchorDate) await saveAppSettings({ careServiceSchedule: next });
  }

  async function setAnchorDate(anchorDate: string, pickupWeekday: number, cadence: 'weekly' | 'fortnightly' = schedule?.cadence ?? 'fortnightly') {
    const next: CareServiceCadenceSchedule = { cadence, pickupWeekday, anchorDate };
    setSchedule(next);
    await saveAppSettings({ careServiceSchedule: next });
  }

  async function toggleDressShirtMandatoryPressing(value: boolean) {
    setDressShirtMandatoryPressing(value);
    await saveAppSettings({ dressShirtMandatoryPressing: value });
  }

  async function toggleAutoAssumeReturn(value: boolean) {
    setAutoAssumeReturn(value);
    await saveAppSettings({ careServiceAutoAssumeReturn: value });
  }

  async function setReturnOffsetDays(days: number) {
    setReturnOffsetDaysState(days);
    await saveAppSettings({ careServiceReturnOffsetDays: days });
  }

  async function setReturnTime(time: string) {
    setReturnTimeState(time);
    await saveAppSettings({ careServiceReturnTime: time });
  }

  const nextPickupDate = schedule?.anchorDate
    ? (() => {
        for (let offset = 0; offset < 14; offset++) {
          const d = new Date();
          d.setDate(d.getDate() + offset);
          const key = getLocalDayKey(d);
          if (isScheduledPickupDate(key, schedule)) return key;
        }
        return null;
      })()
    : null;

  return {
    isLoaded,
    schedule,
    dressShirtMandatoryPressing,
    autoAssumeReturn,
    returnOffsetDays,
    returnTime,
    nextPickupDate,
    weekdayLabel: schedule ? WEEKDAY_LABELS[schedule.pickupWeekday] : undefined,
    setPickupWeekday,
    setCadence,
    setAnchorDate,
    toggleDressShirtMandatoryPressing,
    toggleAutoAssumeReturn,
    setReturnOffsetDays,
    setReturnTime,
  };
}

export { WEEKDAY_LABELS };
