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
