import { describe, expect, it } from 'vitest';

import { spacing } from '@/constants/theme';
import {
  WEEK_CONTENT_COLUMN_STYLE,
  WEEK_DATE_COLUMN_WRAPPER_STYLE,
  WEEK_DAY_ROW_STYLE,
  WEEK_TRAILING_COLUMN_STYLE,
} from '../week-row-styles';

// Regression guard for a real, twice-reported on-device defect: Week's day
// rows rendered as a vertical stack instead of three horizontal columns,
// with no defect findable by static review of the JSX alone. This pins the
// one property that actually governs the symptom (flexDirection) as a
// literal value on the exported style constants WeekDayCard/ClosetWeekDayCard
// both consume, so a future edit that drops or flips it fails immediately —
// without needing a native layout engine to catch it.
describe('week-row-primitives — day-row layout', () => {
  it('the day row is a horizontal flex container, full-width', () => {
    expect(WEEK_DAY_ROW_STYLE.flexDirection).toBe('row');
    expect(WEEK_DAY_ROW_STYLE.width).toBe('100%');
    // The three regions are vertically centred in the row, and the row
    // itself is not a flex child of anything (no `flex` key) — it fills
    // its parent by width, so nothing above it can re-orient it.
    expect(WEEK_DAY_ROW_STYLE.alignItems).toBe('center');
    expect((WEEK_DAY_ROW_STYLE as Record<string, unknown>).flex).toBeUndefined();
  });

  it('the row never wraps — a wrap would stack the three regions vertically, the exact reported symptom', () => {
    for (const style of [WEEK_DAY_ROW_STYLE, WEEK_CONTENT_COLUMN_STYLE, WEEK_TRAILING_COLUMN_STYLE, WEEK_DATE_COLUMN_WRAPPER_STYLE]) {
      expect((style as Record<string, unknown>).flexWrap).toBeUndefined();
    }
  });

  it('spacing between the regions is explicit margins, not `gap` — the margin is the mechanism, pinned here, not just the absence', () => {
    // Date column -> content column, and content column -> trailing column.
    expect(WEEK_DATE_COLUMN_WRAPPER_STYLE.marginRight).toBe(spacing.md);
    expect(WEEK_CONTENT_COLUMN_STYLE.marginRight).toBe(spacing.md);
    // The trailing column is last, so it carries no trailing margin.
    expect((WEEK_TRAILING_COLUMN_STYLE as Record<string, unknown>).marginRight).toBeUndefined();
  });

  it('the content column flexes to fill remaining space and cannot overflow its siblings', () => {
    expect(WEEK_CONTENT_COLUMN_STYLE.flex).toBe(1);
    expect(WEEK_CONTENT_COLUMN_STYLE.minWidth).toBe(0);
  });

  it('the date and trailing columns never shrink the fixed-width regions', () => {
    expect(WEEK_DATE_COLUMN_WRAPPER_STYLE.flexShrink).toBe(0);
    expect(WEEK_TRAILING_COLUMN_STYLE.flexShrink).toBe(0);
    expect(WEEK_TRAILING_COLUMN_STYLE.flexDirection).toBe('row');
  });

  it('none of the shared row styles use `gap` — explicit margins only, to rule out a Yoga/gap support discrepancy', () => {
    for (const style of [WEEK_DAY_ROW_STYLE, WEEK_CONTENT_COLUMN_STYLE, WEEK_TRAILING_COLUMN_STYLE, WEEK_DATE_COLUMN_WRAPPER_STYLE]) {
      expect((style as Record<string, unknown>).gap).toBeUndefined();
    }
  });
});
