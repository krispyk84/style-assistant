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
 * explanation. Names every missing REQUIRED input, in the order the form
 * asks for them, and nothing optional. Returns null when the control isn't
 * blocked by missing input (an upload in progress already says so in the
 * button's own label). An omitted flag means "this mode doesn't ask for
 * it"; only an explicit `false` counts as missing.
 */
export function describeMissingGenerationInput(input: {
  hasStartingPiece: boolean;
  hasFormality?: boolean;
  /** Ask a stylist only. */
  hasStylist?: boolean;
  /** Ask a stylist only — the conversational brief. */
  hasBrief?: boolean;
}): string | null {
  const missing: string[] = [];
  if (!input.hasStartingPiece) missing.push('add a starting piece');
  if (input.hasFormality === false) missing.push('choose a formality');
  if (input.hasStylist === false) missing.push('choose a stylist');
  if (input.hasBrief === false) missing.push('tell your stylist what you need');
  if (!missing.length) return null;
  const joined =
    missing.length === 1 ? missing[0]! : `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`;
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)} to continue.`;
}

// ── Look-count policy (D02, #51) ─────────────────────────────────────────────
//
// One vocabulary for every structured mode: 1 / 3 / 5, default 3. A mode
// offers the subset its generation path actually supports — never a choice
// the results screen would silently clamp.

/** The structured look-count choices (D02). */
export const GENERATION_LOOK_COUNT_OPTIONS = [1, 3, 5] as const;

export type GenerationLookCount = (typeof GENERATION_LOOK_COUNT_OPTIONS)[number];

/**
 * Style a piece's ceiling. Its same-tier looks fan out into separate
 * variant requests, and that machinery is capped at 3 end to end
 * (`buildVariantRequestIds` / `parseLookCount` in lib/look-route.ts, the
 * submit mapper's clamp). Raising it would multiply paid image requests,
 * so 5 is not offered there — the UI says so instead of hiding it.
 */
export const STYLE_A_PIECE_MAX_LOOKS = 3;

/** The D02 choices a mode can honestly offer, up to its own ceiling. */
export function lookCountOptionsUpTo(max: number): GenerationLookCount[] {
  return GENERATION_LOOK_COUNT_OPTIONS.filter((count) => count <= max);
}

// ── Closet sourcing (D03, #52) ───────────────────────────────────────────────

export type ClosetSourcingState = {
  /** The value the request will actually be sent with. */
  effectiveClosetOnly: boolean;
  /** Whether the closet-only switch is offered at all. */
  showToggle: boolean;
  /**
   * The sentence that states the effective sourcing whenever the switch is
   * NOT shown (null when the switch itself carries the state). Never
   * silent: the user always knows whether looks are drawn from their
   * wardrobe or may add pieces (D03's governing principle).
   */
  note: string | null;
};

/**
 * Resolves what the closet-only setting really is for a pending request.
 * Below the closet-readiness threshold the switch isn't offered and
 * closet-only is effectively off — that state is stated, not hidden
 * (Package 02 flagged the silent version: D01's T2 confirmation fired for
 * a setting the user had never seen). While the closet is still loading,
 * the requested value stands and nothing is claimed yet.
 */
export function resolveClosetSourcing(input: {
  requestedClosetOnly: boolean;
  closetLoaded: boolean;
  closetReady: boolean;
  /** The first readiness shortfall, e.g. "2 more bottoms". */
  readinessShortfall?: string | null;
}): ClosetSourcingState {
  if (!input.closetLoaded) {
    return { effectiveClosetOnly: input.requestedClosetOnly, showToggle: false, note: null };
  }
  if (input.closetReady) {
    return { effectiveClosetOnly: input.requestedClosetOnly, showToggle: true, note: null };
  }
  const unlock = input.readinessShortfall
    ? ` Add ${input.readinessShortfall} to style from your closet only.`
    : '';
  return {
    effectiveClosetOnly: false,
    showToggle: false,
    note: `Your closet is still small, so looks may include pieces you don't own.${unlock}`,
  };
}

/**
 * Ask a stylist's primary action — "Ask Alessandra for 3 looks". The same
 * intent as its Create-sheet entry and screen title (#46).
 */
export function buildAskStylistLabel(stylistName: string | null, lookCount: number): string {
  return `Ask ${stylistName?.trim() || 'a stylist'} for ${looks(lookCount)}`;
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
