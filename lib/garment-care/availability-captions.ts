// Shared availability captions — Project Swiss ER07 (Round 3) extracted
// these out of components/closet/wardrobe/WearAndCareSection.tsx so the
// Care Dashboard's new "Away for professional care" section (Round 3,
// section 9) shows the exact same wording for the exact same states,
// rather than a second, independently-maintained copy drifting from it.

import { parseDayKey } from '@/lib/week-days';

export const AVAILABILITY_CAPTIONS: Record<string, (expected?: string) => string> = {
  'sent-out': () => 'Sent out for care',
  'expected-return': (expected) => `At the cleaner — back ${expected ? formatShortDate(expected) : 'soon'}`,
  'delayed-return': (expected) => `Return overdue${expected ? ` — expected ${formatShortDate(expected)}` : ''}`,
  'awaiting-professional-care': () => 'Awaiting pickup for professional care',
  'manually-unavailable': () => 'Marked unavailable',
  'mandatory-care-outstanding': () => 'Care needed before wearing again',
  'optional-care-due': () => 'Due for care — still wearable',
};

export function formatShortDate(dayKey: string): string {
  const date = parseDayKey(dayKey);
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
