import { useEffect, useState } from 'react';

import { loadAppSettings, saveAppSettings } from '@/lib/app-settings-storage';
import { getLocalDayKey, isScheduledPickupDate, type CareServiceCadenceSchedule } from '@/lib/week-days';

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
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    void loadAppSettings().then((settings) => {
      setSchedule(settings.careServiceSchedule);
      setDressShirtMandatoryPressing(Boolean(settings.dressShirtMandatoryPressing));
      setAutoAssumeReturn(settings.careServiceAutoAssumeReturn ?? true);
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
    nextPickupDate,
    weekdayLabel: schedule ? WEEKDAY_LABELS[schedule.pickupWeekday] : undefined,
    setPickupWeekday,
    setCadence,
    setAnchorDate,
    toggleDressShirtMandatoryPressing,
    toggleAutoAssumeReturn,
  };
}

export { WEEKDAY_LABELS };
