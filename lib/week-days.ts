// ── Week day-window computation — pure, no native/DB dependency ─────────────
//
// Extracted from lib/week-plan-storage.ts specifically so it can be
// regression-tested directly: that file imports lib/db/client.ts, which
// pulls in expo-sqlite (a native module that can't run under vitest/Node —
// see lib/db/__tests__/test-db.ts's own header comment for the same
// constraint elsewhere in this codebase).

export function getLocalDayKey(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// dayKey is a plain "YYYY-MM-DD" string -- parsed via explicit local-time
// components, not `new Date(dayKey)`, which would parse as UTC midnight and
// can read back a day off in a negative-UTC-offset timezone.
export function parseDayKey(dayKey: string): Date {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

/**
 * Daily Cycle package (next-morning follow-up) — "yesterday" relative to
 * `now`, as a dayKey. Built from local calendar FIELDS (year/month/date-1),
 * the same discipline getLocalDayKey/parseDayKey already use, never epoch
 * arithmetic (`now.getTime() - 86400000`) — a fixed-24h subtraction reads
 * back a day wrong across a daylight-saving transition, since a local day
 * is not always exactly 24 real hours. The JS `Date` constructor correctly
 * normalizes a day-of-month of 0 or negative (e.g. new Date(2026, 2, 0) is
 * the last day of February), so month/year rollovers need no special-casing.
 */
export function getYesterdayDayKey(now: Date): string {
  return getLocalDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
}

/**
 * `weekOffset` shifts the whole 7-day window by that many weeks (0 = the
 * current week starting today, 1 = the next 7 days after that, -1 = the
 * previous 7 days) — WeekScreen's own previous/next/today navigation. Every
 * existing caller that omits it keeps getting exactly today's week, unchanged.
 */
export function getNextSevenDays(weekOffset = 0) {
  const baseDate = new Date();
  baseDate.setDate(baseDate.getDate() + weekOffset * 7);
  const days: { dayKey: string; dayLabel: string }[] = [];

  // Exactly 7 days (0-6) — a prior version ran through offset 7 as well, an
  // off-by-one that silently returned 8 days instead of 7.
  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(baseDate);
    date.setDate(baseDate.getDate() + offset);

    days.push({
      dayKey: getLocalDayKey(date),
      dayLabel: date.toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      }),
    });
  }

  return days;
}

/**
 * "6–12 Dec 2026" within one month, "28 Nov – 4 Dec 2026" across a month
 * boundary — always day-month-year order, deliberately, regardless of the
 * device locale's own date-ORDER convention (a US locale's
 * `toLocaleDateString` would otherwise render "Dec 12, 2026", which reads
 * as broken glued onto a bare leading day number — "6–Dec 12, 2026"). The
 * MONTH NAME text itself still comes from the locale (so it translates),
 * only the day/month/year positions are fixed.
 */
export function formatWeekRange(days: { dayKey: string }[]): string {
  if (!days.length) return '';
  const start = parseDayKey(days[0]!.dayKey);
  const end = parseDayKey(days[days.length - 1]!.dayKey);
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const endMonth = end.toLocaleDateString(undefined, { month: 'short' });
  const year = end.getFullYear();
  if (sameMonth) {
    return `${start.getDate()}–${end.getDate()} ${endMonth} ${year}`;
  }
  const startMonth = start.toLocaleDateString(undefined, { month: 'short' });
  return `${start.getDate()} ${startMonth} – ${end.getDate()} ${endMonth} ${year}`;
}

// ── Professional-care scheduling date math (Project Rotation Package 3) ─────
// Pure calendar arithmetic, same spirit as getNextSevenDays above — no DB/
// AsyncStorage dependency, so care-service.ts and the reconciliation routine
// never need to touch app-settings-storage.ts just to answer a date
// question, and this stays directly unit-testable. date.setDate(date.getDate()
// + n) below is DST-safe: JS Date's local getters/setters operate on
// wall-clock calendar fields, not raw millisecond/UTC-offset arithmetic, so a
// day added across a DST transition still lands on the correct next calendar
// day at local midnight.

export type CareServiceCadenceSchedule = {
  cadence: 'weekly' | 'fortnightly';
  /** 0 (Sunday) – 6 (Saturday). */
  pickupWeekday: number;
  /** "YYYY-MM-DD" — a real pickup date the fortnight is anchored to (ROTATION_DATA_MODEL.md §3: never an invented/hardcoded anchor — this must come from user configuration). */
  anchorDate: string;
};

/**
 * Whether `dateKey` is a scheduled pickup day under `schedule`. For
 * `cadence: 'weekly'`, every occurrence of `pickupWeekday` qualifies. For
 * `'fortnightly'`, only every OTHER occurrence qualifies, counted in whole
 * weeks from `anchorDate` (which must itself fall on `pickupWeekday` — the
 * caller's configuration responsibility, not validated here).
 */
export function isScheduledPickupDate(dateKey: string, schedule: CareServiceCadenceSchedule): boolean {
  const date = parseDayKey(dateKey);
  if (date.getDay() !== schedule.pickupWeekday) return false;
  if (schedule.cadence === 'weekly') return true;
  const anchor = parseDayKey(schedule.anchorDate);
  // Whole-week difference via UTC-noon instants for each calendar date
  // (never raw local-midnight ms subtraction) — noon UTC sits far from any
  // local DST transition, so the difference is always an exact multiple of
  // 24h regardless of which side of a DST change either date falls on.
  const anchorUtcNoon = Date.UTC(anchor.getFullYear(), anchor.getMonth(), anchor.getDate(), 12);
  const dateUtcNoon = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const weeksSinceAnchor = Math.round((dateUtcNoon - anchorUtcNoon) / (7 * 24 * 60 * 60 * 1000));
  return weeksSinceAnchor % 2 === 0;
}

/** `pickupDateKey` plus `returnOffsetDays` calendar days — e.g. a Monday pickup with offset 4 returns the following Friday. The offset is caller-supplied, never hardcoded here, so a different service's cadence isn't forced through this same "4". */
export function computeExpectedReturnDate(pickupDateKey: string, returnOffsetDays: number): string {
  const date = parseDayKey(pickupDateKey);
  date.setDate(date.getDate() + returnOffsetDays);
  return getLocalDayKey(date);
}
