import { motion } from '@/constants/theme';

// Pure drag-to-dismiss decisions for bottom sheets (DESIGN.md → Vesture
// Motion & Interaction → Gesture quality). Dependency-free beyond the motion
// tokens so the thresholds are unit-testable without a native layout engine.

/** Release velocity (pt/ms, PanResponder's `vy`) past which a downward flick dismisses even a short drag. */
export const SHEET_DISMISS_VELOCITY = 0.5;

/** Minimum downward travel (pt) before a sheet claims the gesture -- below this it is still a tap. */
export const SHEET_DRAG_CLAIM_DISTANCE = 8;

/**
 * Claim the gesture only for a real downward drag that is more vertical than
 * horizontal, so a tap or a horizontal swipe inside the sheet is never stolen.
 */
export function shouldClaimSheetDrag(dy: number, dx: number): boolean {
  return dy > SHEET_DRAG_CLAIM_DISTANCE && dy > Math.abs(dx);
}

/**
 * Settle on release from real motion (distance OR velocity), not one fixed
 * distance: past `motion.swipeCommitThreshold`, or a quick downward flick,
 * dismisses; anything else snaps back.
 */
export function shouldDismissSheetDrag(dy: number, vy: number): boolean {
  return dy > motion.swipeCommitThreshold || vy > SHEET_DISMISS_VELOCITY;
}
