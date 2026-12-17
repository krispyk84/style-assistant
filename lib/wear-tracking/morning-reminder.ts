// Next-morning wear-confirmation follow-up — Project Rotation Daily Cycle
// package. Pure eligibility logic, no RN/DB/AsyncStorage dependency (same
// spirit as week-wear-confirmation.ts's own fast-path/eligibility helpers),
// so the deterministic rules in section 5 of the brief are directly
// unit-testable without a real app lifecycle. The caller (useMorningWearReminder)
// supplies real local-first data (yesterday's plan, whether it's already
// resolved, the persisted dismissal) and this module only decides yes/no.

/** Default morning eligibility threshold — 7 AM local time, per the brief. Local hour, never UTC, so it tracks the device's own timezone/DST automatically. */
export const MORNING_REMINDER_ELIGIBLE_HOUR = 7;

export function isEligibleMorningHour(now: Date, eligibleHour: number = MORNING_REMINDER_ELIGIBLE_HOUR): boolean {
  return now.getHours() >= eligibleHour;
}

export type MorningReminderDismissal = { dayKey: string } | null;

export type MorningReminderEligibilityInput = {
  now: Date;
  /** Yesterday's dayKey, relative to `now` — lib/week-days.ts's getYesterdayDayKey. */
  yesterdayKey: string;
  /** Whether yesterday actually had a planned outfit at all — an unplanned day never gets a reminder. */
  hasPlan: boolean;
  /** Whether yesterday's CURRENT plan already has a logged wear event or an active decline — see week-wear-confirmation.ts's hasLoggedWearForDate/isDayDeclined, both already stale-detection-aware against the plan's current requestId. */
  isResolved: boolean;
  /** The persisted "Not now" dismissal, if any — lib/app-settings-storage.ts's morningWearReminderDismissal. Only ever suppresses a repeat for the SAME yesterdayKey; once a new day passes and "yesterday" advances, an old dismissal record for a now-two-days-ago date no longer matches and has no further effect (the brief's "limit automatic follow-up to yesterday's unresolved planned outfit — allow older outfits to be confirmed manually through Week"). */
  dismissal: MorningReminderDismissal;
  eligibleHour?: number;
};

/**
 * The single deterministic gate the brief's section 5 describes. Every
 * condition here is a plain fact check — no timers, no counters, no
 * backlog: a caller re-evaluates this fresh on every launch/foreground
 * resume, and it always returns the same answer for the same inputs.
 */
export function shouldShowMorningReminder(input: MorningReminderEligibilityInput): boolean {
  if (!input.hasPlan) return false;
  if (input.isResolved) return false;
  if (input.dismissal && input.dismissal.dayKey === input.yesterdayKey) return false;
  if (!isEligibleMorningHour(input.now, input.eligibleHour)) return false;
  return true;
}
