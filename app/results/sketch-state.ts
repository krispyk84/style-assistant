// UI-side illustration state for the tiered generation flows (Style a piece
// / multi-look / multi-tier) — Corrective Pass Phase 2, P1 decoupling.
//
// The recommendation axis (Queued/Generating/Validating/Ready/Failed) and
// the illustration axis below are independent: a recommendation can be
// Ready while its illustration is still Queued/Generating, and a failed
// illustration never invalidates its recommendation (and vice versa).
// States use the shared registry vocabulary (SketchJobState) so the tier
// screens, the closet path, and the service layer all mean the same thing
// by 'queued' / 'generating' / 'ready' / 'failed' / 'cancelled'.
//
// Two mappings the UI must apply because the wire type cannot express
// them (LookRecommendation.sketchStatus is only 'pending' | 'ready' |
// 'failed'):
// - 'cancelled' renders as 'failed' with CANCELLED_SKETCH_MESSAGE as the
//   panel's failedDetail — the illustration is not coming back, and the
//   retry affordance is the recovery.
// - an orphaned job (getOutfitSketch NOT_FOUND — the registry is
//   session-lived, so a restart orphans a persisted 'pending' sketch)
//   renders as 'failed' with ORPHANED_SKETCH_MESSAGE, again with retry as
//   the recovery. Neither mapping touches the persisted row.

import type { SketchJobState } from '@/lib/closet-ai/closet-sketch-job-registry';

export type { SketchJobState };

/** A sketch job that has reached a terminal state — no further polling. */
export function isSketchTerminal(state: SketchJobState): boolean {
  return state === 'ready' || state === 'failed' || state === 'cancelled';
}

/**
 * The illustration state for a recommendation that has just landed (or
 * been re-read from persistence). A 'pending' sketch reads 'queued': the
 * registry stores a registered-but-unresolved job as 'queued', and the
 * 4s poll cannot distinguish queued from generating (getOutfitSketch
 * collapses both to 'pending') — the panel copy says "Illustrating…"
 * for either, so no wording depends on the distinction.
 */
export function initialSketchState(
  sketchStatus: 'pending' | 'ready' | 'failed' | undefined,
): SketchJobState {
  if (sketchStatus === 'ready') return 'ready';
  if (sketchStatus === 'failed') return 'failed';
  if (sketchStatus === 'pending') return 'queued';
  return 'not-started';
}

/** UI-local detail line for a user-cancelled illustration (rendered as failed — see module header). */
export const CANCELLED_SKETCH_MESSAGE = 'Illustration cancelled.';

/** UI-local detail line for a sketch whose registry job is gone — recoverable via retry. */
export const ORPHANED_SKETCH_MESSAGE = 'Illustration interrupted. Retry to generate it.';

/**
 * Applies a UI illustration state onto a recommendation for rendering.
 * 'cancelled' has no wire representation, so it renders as 'failed'
 * with the cancelled message as the detail — the card, the comparison
 * gate, and the viewer all read the same derived recommendation, so
 * they agree.
 */
export function applySketchStateToRecommendation<T extends { sketchStatus?: 'pending' | 'ready' | 'failed'; sketchErrorMessage?: string | null }>(
  recommendation: T,
  state: SketchJobState,
  errorMessage?: string | null,
): T {
  if (state === 'cancelled') {
    return { ...recommendation, sketchStatus: 'failed', sketchErrorMessage: CANCELLED_SKETCH_MESSAGE };
  }
  if (state === 'failed') {
    // A failed job renders as failed whether or not a detail message was
    // supplied (callers pre-merge one into the recommendation when they
    // have it); the explicit argument wins when given.
    return {
      ...recommendation,
      sketchStatus: 'failed',
      ...(errorMessage !== undefined ? { sketchErrorMessage: errorMessage } : {}),
    };
  }
  return recommendation;
}
