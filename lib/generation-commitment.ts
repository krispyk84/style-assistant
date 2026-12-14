// Generation commitment boundary — D01 (Project Swiss Package 02, #47).
//
// Pure, dependency-free logic shared by every generation-ready creation
// surface (Style a piece, Ask a stylist, Build from closet):
//
// 1. An inline summary of what the primary action will do — what will be
//    generated and how many looks. No usage/cost wording: the app has no
//    per-request cost signal it can substantiate (Settings' AI-cost figure
//    is a historical aggregate, not an estimate for this request), so the
//    summary never invents tokens, dollars or other precision.
// 2. An extra confirmation step ONLY when one of Karim's three approved
//    triggers applies (O-1, resolved Dec 14, 2026):
//    - T1 `look-count-above-default` — more looks than the default of 3;
//    - T2 `closet-only-off` — the request may suggest unowned pieces;
//    - T3 `regenerates-saved-look` — it regenerates over a saved look.
//    No trigger → the inline summary + the primary action is the whole
//    commitment boundary.
//
// The T1 threshold lives here, in ONE named place, so Package 03 (D02)
// can align the creation flows' actual defaults to it. This file does not
// change any default.

/** The default number of looks (D02). D01's T1 fires only ABOVE this. */
export const GENERATION_DEFAULT_LOOK_COUNT = 3;

export type GenerationTrigger = 'look-count-above-default' | 'closet-only-off' | 'regenerates-saved-look';

export type GenerationRequestShape = {
  /** Total looks this request will generate. */
  lookCount: number;
  /** True when every piece must come from the user's own closet. */
  closetOnly: boolean;
  /** True when the request regenerates over an existing saved look. */
  regeneratesSavedLook?: boolean;
};

/** Every approved trigger the pending request meets, in T1/T2/T3 order. */
export function evaluateGenerationTriggers(request: GenerationRequestShape): GenerationTrigger[] {
  const triggers: GenerationTrigger[] = [];
  if (request.lookCount > GENERATION_DEFAULT_LOOK_COUNT) triggers.push('look-count-above-default');
  if (!request.closetOnly) triggers.push('closet-only-off');
  if (request.regeneratesSavedLook) triggers.push('regenerates-saved-look');
  return triggers;
}

/** True only when at least one approved trigger applies. */
export function requiresGenerationConfirmation(request: GenerationRequestShape): boolean {
  return evaluateGenerationTriggers(request).length > 0;
}

/** One plain sentence per trigger, for the confirmation sheet. */
export function describeGenerationTrigger(trigger: GenerationTrigger): string {
  switch (trigger) {
    case 'look-count-above-default':
      return `That's more than the usual ${GENERATION_DEFAULT_LOOK_COUNT} looks.`;
    case 'closet-only-off':
      return "Closet-only is off, so looks may include pieces you don't own.";
    case 'regenerates-saved-look':
      return 'This replaces a saved look.';
  }
}

export type GenerationMode = 'style-a-piece' | 'ask-a-stylist' | 'build-from-closet';

export type GenerationSummaryInput = GenerationRequestShape & {
  mode: GenerationMode;
  /** Number of starting pieces (Style a piece / Ask a stylist). */
  startingPieceCount?: number;
  /** The chosen stylist's name (Ask a stylist), if one is selected. */
  stylistName?: string | null;
};

/**
 * Why a disabled primary action is disabled — #53's prerequisite
 * explanation on the surfaces this package owns. Returns null when the
 * control isn't blocked by missing input (an upload in progress already
 * says so in the button's own label).
 */
export function describeMissingGenerationInput(input: { hasStartingPiece: boolean; hasFormality?: boolean }): string | null {
  const needsPiece = !input.hasStartingPiece;
  const needsFormality = input.hasFormality === false;
  if (needsPiece && needsFormality) return 'Add a starting piece and choose a formality to continue.';
  if (needsPiece) return 'Add a starting piece to continue.';
  if (needsFormality) return 'Choose a formality to continue.';
  return null;
}

function looks(count: number): string {
  return count === 1 ? '1 look' : `${count} looks`;
}

/**
 * The inline summary shown beside the primary action, built from the
 * actual pending request state. What + how many, and whether the pieces
 * are limited to the user's closet — nothing about cost.
 */
export function buildGenerationSummary(input: GenerationSummaryInput): string {
  const count = looks(input.lookCount);
  if (input.mode === 'build-from-closet') {
    // Build from closet draws only on owned pieces by construction.
    return `${count}, using only pieces you own.`;
  }
  const pieces = (input.startingPieceCount ?? 0) > 1 ? 'your starting pieces' : 'your starting piece';
  const lead =
    input.mode === 'ask-a-stylist'
      ? `${input.stylistName?.trim() || 'Your stylist'} styles ${count} around ${pieces}.`
      : `${count.charAt(0).toUpperCase()}${count.slice(1)} around ${pieces}.`;
  const sourcing = input.closetOnly ? 'Only pieces you own.' : "May include pieces you don't own.";
  return `${lead} ${sourcing}`;
}
