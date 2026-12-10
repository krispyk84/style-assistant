import { describe, it, expect } from 'vitest';

import { motion } from '@/constants/theme';
import {
  SHEET_DISMISS_VELOCITY,
  SHEET_DRAG_CLAIM_DISTANCE,
  shouldClaimSheetDrag,
  shouldDismissSheetDrag,
} from '@/lib/sheet-gesture';

// DESIGN.md → Vesture Motion & Interaction → Gesture quality: a sheet claims
// only a real, mostly-vertical downward drag, and settles on distance OR
// velocity (motion.swipeCommitThreshold), never one fixed distance.

describe('shouldClaimSheetDrag', () => {
  it('ignores a tap-sized movement', () => {
    expect(shouldClaimSheetDrag(SHEET_DRAG_CLAIM_DISTANCE, 0)).toBe(false);
  });

  it('claims a real downward drag', () => {
    expect(shouldClaimSheetDrag(SHEET_DRAG_CLAIM_DISTANCE + 1, 0)).toBe(true);
  });

  it('never claims an upward or a mostly-horizontal drag', () => {
    expect(shouldClaimSheetDrag(-40, 0)).toBe(false);
    expect(shouldClaimSheetDrag(20, 30)).toBe(false);
    expect(shouldClaimSheetDrag(20, -30)).toBe(false);
  });
});

describe('shouldDismissSheetDrag', () => {
  it('dismisses past the shared swipe-commit threshold', () => {
    expect(shouldDismissSheetDrag(motion.swipeCommitThreshold + 1, 0)).toBe(true);
    expect(shouldDismissSheetDrag(motion.swipeCommitThreshold, 0)).toBe(false);
  });

  it('dismisses a short but quick downward flick', () => {
    expect(shouldDismissSheetDrag(20, SHEET_DISMISS_VELOCITY + 0.1)).toBe(true);
  });

  it('snaps back from a short, slow drag', () => {
    expect(shouldDismissSheetDrag(20, 0.1)).toBe(false);
  });
});
