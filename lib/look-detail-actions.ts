// ── Look detail — D04 context-sensitive actions (Project Swiss Package 07, #60) ──
//
// The canonical Outfit Details screen (Tier Detail → LookResultCardView) is
// reached from several places: Week's calendar, Home, and the two Looks
// collections. Only the Looks collections know what state the opened look
// is in — a saved favourite, or an immutable History record — so only they
// pass a detail context through the route. Every other origin passes none,
// and the screen then shows exactly what it showed before this package (no
// Save, no overflow menu): Week and Home are unchanged by construction.
//
// D04 (PRODUCT_DECISIONS.md): one meaningful primary action plus a few
// state-appropriate secondary actions.
// - History look: primary "Save to favourites" (states its consequence).
//   No Edit (a History record is immutable). Delete stays on the History
//   tile's contextual menu — it is not repeated on the detail.
// - Favourite look: NO Save. Its primary stays the screen's existing
//   "Review my outfit"; "Remove from favourites" lives in the header's
//   overflow menu, destructive-styled, behind an explicit confirmation.
// - No context (Week, Home): no Save, no overflow — unchanged.
//
// Planner actions (Add to week, Wear this, Add to planner) are gated on
// O-2 / Round 7 and are deliberately absent from this model.
//
// Pure: no React Native imports, directly unit-testable.

export type LookDetailContext =
  | { source: 'favourite'; savedOutfitId: string }
  | { source: 'history' };

/** Route params that carry a LookDetailContext (strings — expo-router serialises every param). */
export type LookDetailContextParams = {
  lookSource?: string;
  savedOutfitId?: string;
};

export function encodeLookDetailContext(context: LookDetailContext | undefined): LookDetailContextParams {
  if (!context) return {};
  if (context.source === 'favourite') return { lookSource: 'favourite', savedOutfitId: context.savedOutfitId };
  return { lookSource: 'history' };
}

/**
 * Reads the context back from route params. Anything malformed (an unknown
 * source, a favourite without its saved id) resolves to `null` — the
 * no-context behaviour — so a bad param can never expose an action whose
 * target the screen cannot identify.
 */
export function parseLookDetailContext(params: LookDetailContextParams): LookDetailContext | null {
  if (params.lookSource === 'favourite') {
    return params.savedOutfitId ? { source: 'favourite', savedOutfitId: params.savedOutfitId } : null;
  }
  if (params.lookSource === 'history') return { source: 'history' };
  return null;
}

export const SAVE_TO_FAVOURITES_LABEL = 'Save to favourites';
export const SAVED_TO_FAVOURITES_LABEL = 'Saved to favourites';
export const REMOVE_FROM_FAVOURITES_LABEL = 'Remove from favourites';

export type LookDetailOverflowActionKey = 'remove-favourite';

export type LookDetailOverflowAction = {
  key: LookDetailOverflowActionKey;
  label: string;
  destructive: boolean;
};

export type LookDetailActionModel = {
  /** Whether the card's Save seam is wired at all. */
  showSave: boolean;
  /** Contextual actions for the header's overflow menu — empty means no overflow control. */
  overflow: LookDetailOverflowAction[];
};

const NO_ACTIONS: LookDetailActionModel = { showSave: false, overflow: [] };

export function resolveLookDetailActions(context: LookDetailContext | null): LookDetailActionModel {
  if (!context) return NO_ACTIONS;
  if (context.source === 'history') return { showSave: true, overflow: [] };
  return {
    showSave: false,
    overflow: [{ key: 'remove-favourite', label: REMOVE_FROM_FAVOURITES_LABEL, destructive: true }],
  };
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
