// ── Look detail — D04 context-sensitive actions (Project Swiss Package 07, #60) ──
//
// The canonical Outfit Details screen (Tier Detail → LookResultCardView) is
// reached from several places: Week's calendar, Home, and the two Looks
// collections. Only the Looks collections know what state the opened look
// is in — a saved favourite, or an immutable History record — so only they
// pass a detail context through the route and get Save/Add-to-week/Remove
// actions; Home passes a 'home' context purely as an ILLUSTRATION-WIDTH
// signal (Project Swiss ER03), and Week passes a 'week' context purely as a
// PLANNED-DATE signal (Project Swiss ER06 — the planned day's label, shown
// as the screen's first metadata tag) — neither carries any actions, see
// resolveLookDetailActions below.
//
// D04 (PRODUCT_DECISIONS.md): one meaningful primary action plus a few
// state-appropriate secondary actions.
// - History look: primary "Save to favourites" (states its consequence).
//   No Edit (a History record is immutable). Delete stays on the History
//   tile's contextual menu — it is not repeated on the detail.
// - Favourite look: NO Save (it's already one). "Add to week" (through
//   LookResultCardView's existing onAddToWeek seam, the same one Week/Home
//   omit) and "Remove from favourites" (a direct heart-icon button, not
//   hidden behind a header overflow menu — Project Swiss ER05: reversible,
//   not destructive, so not styled like a delete) are both direct actions.
// - No context, a 'home' context, or a 'week' context: no Save, no Add to
//   week, no Remove — unchanged.
//
// "Wear this" / "Add to planner" stay out of this model — those are
// Home-hero-specific, not look-detail actions.
//
// Pure: no React Native imports, directly unit-testable.

export type LookDetailContext =
  | { source: 'favourite'; savedOutfitId: string }
  | { source: 'history' }
  | { source: 'home' }
  | { source: 'week'; dayLabel: string };

/** Route params that carry a LookDetailContext (strings — expo-router serialises every param). */
export type LookDetailContextParams = {
  lookSource?: string;
  savedOutfitId?: string;
  dayLabel?: string;
};

export function encodeLookDetailContext(context: LookDetailContext | undefined): LookDetailContextParams {
  if (!context) return {};
  if (context.source === 'favourite') return { lookSource: 'favourite', savedOutfitId: context.savedOutfitId };
  if (context.source === 'home') return { lookSource: 'home' };
  if (context.source === 'week') return { lookSource: 'week', dayLabel: context.dayLabel };
  return { lookSource: 'history' };
}

/**
 * Reads the context back from route params. Anything malformed (an unknown
 * source, a favourite without its saved id, a week without its day label)
 * resolves to `null` — the no-context behaviour — so a bad param can never
 * expose an action whose target the screen cannot identify.
 */
export function parseLookDetailContext(params: LookDetailContextParams): LookDetailContext | null {
  if (params.lookSource === 'favourite') {
    return params.savedOutfitId ? { source: 'favourite', savedOutfitId: params.savedOutfitId } : null;
  }
  if (params.lookSource === 'history') return { source: 'history' };
  if (params.lookSource === 'home') return { source: 'home' };
  if (params.lookSource === 'week') {
    return params.dayLabel ? { source: 'week', dayLabel: params.dayLabel } : null;
  }
  return null;
}

export const SAVE_TO_FAVOURITES_LABEL = 'Save to favourites';
export const SAVED_TO_FAVOURITES_LABEL = 'Saved to favourites';
export const REMOVE_FROM_FAVOURITES_LABEL = 'Remove from favourites';

export type LookDetailActionModel = {
  /** Whether the card's Save seam is wired at all. */
  showSave: boolean;
  /** Whether the card's Add-to-week seam is wired at all. */
  showAddToWeek: boolean;
  /** Whether the direct "Remove from favourites" button is wired at all. */
  showRemoveFavourite: boolean;
};

const NO_ACTIONS: LookDetailActionModel = { showSave: false, showAddToWeek: false, showRemoveFavourite: false };

export function resolveLookDetailActions(context: LookDetailContext | null): LookDetailActionModel {
  if (!context || context.source === 'home' || context.source === 'week') return NO_ACTIONS;
  if (context.source === 'history') return { showSave: true, showAddToWeek: false, showRemoveFavourite: false };
  return { showSave: false, showAddToWeek: true, showRemoveFavourite: true };
}

/** Copy for the native confirmation shown before a favourite is removed. */
export function buildRemoveFavouriteConfirmation(lookTitle: string) {
  return {
    title: 'Remove from favourites?',
    message: `“${lookTitle}” will no longer appear in Favourites.`,
    cancelLabel: 'Cancel',
    confirmLabel: 'Remove',
  };
}

/**
 * Copy for the native confirmation shown before a History look is deleted
 * (Follow-up B). The History tile menu's "Delete from history" removes every
 * tier of the request at once, so the message names that consequence.
 * `versionCount` is the number of loaded tier cards sharing the request —
 * pagination is per request, so all of a request's tiers load together.
 */
export function buildDeleteHistoryConfirmation(lookTitle: string, versionCount: number) {
  return {
    title: 'Delete from history?',
    message:
      versionCount > 1
        ? `All ${versionCount} versions of this look, including “${lookTitle}”, will be removed from History.`
        : `“${lookTitle}” will be removed from History.`,
    cancelLabel: 'Cancel',
    confirmLabel: 'Delete',
  };
}
