/**
 * The ONE operational status line for the full-screen generation loader
 * (`components/ui/generation-loader.tsx`). The loader renders exactly
 * this line — never a heading plus a second status line restating it.
 *
 * - Single look: "Curating your look." — a count is never shown, so
 *   "1 of 1" can never appear.
 * - Several looks: "Curating look N of M." where N is the 1-based index
 *   of the look whose text is currently generating (the caller's real
 *   progress), clamped into [1, total].
 * - Variations (swap-in) generation: "Swapping in a few pieces." — its
 *   own single line, never a count.
 *
 * Present-tense, editorial, ends in a period (DESIGN.md's "Loading
 * language"). The wording is "Curating", not "Creating": the loader
 * describes the work in progress, and the count — when shown — is the
 * truthful first-outstanding look, never a fabricated percentage.
 */
export function buildGenerationStatusLine(input: {
  /** Total looks in this request. Anything ≤ 1 is a single look. */
  totalLooks: number;
  /** 1-based index of the look currently generating. Defaults to 1. */
  currentLook?: number;
  /** Variations (swap-in) generation — its own line, never a count. */
  variationsLoading?: boolean;
}): string {
  if (input.variationsLoading) return 'Swapping in a few pieces.';
  const total = Math.max(1, Math.floor(input.totalLooks));
  if (total <= 1) return 'Curating your look.';
  const current = Math.min(Math.max(1, Math.floor(input.currentLook ?? 1)), total);
  return `Curating look ${current} of ${total}.`;
}
