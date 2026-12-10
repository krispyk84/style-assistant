// Wardrobe (collection) pool scoping (C04) — the single enforcement point
// for collection-constrained generation.
//
// A wardrobe is a strict inventory constraint, not a prompt hint: every
// generation service filters its loaded closet pool through
// scopeClosetItemsToWardrobe immediately after loading it, and every
// downstream step — shortlists, idSets, the JSON-schema enum, resolution,
// fillMissingRequiredSlots — then draws from the scoped pool only. That is
// what closes the resolveRole first-valid-ID hole: the fallback and the
// fill pool can only ever substitute an in-collection item, because the
// pool they draw from is already scoped. There is no second, wider pool
// anywhere downstream to fall back to.
//
// When the wardrobe cannot support the request at all (a required role
// has no eligible pieces, or the wardrobe is too small), the service
// throws CollectionCannotSupportError BEFORE any paid AI call. It never
// silently widens the pool to All my closet — widening is a user decision,
// offered as a recovery option in the message, not something the service
// does on its own.
//
// The matcher (lib/closet-match*) is display-only and has no callers in
// any generation service — collection scoping filters the pool before
// shortlists; that is the enforcement point.

import { getWardrobeCollectionById, getWardrobeCollectionItemIds } from '@/lib/db/repositories/collections.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';

export type WardrobeScope<TItem extends { id: string }> = {
  /** The requested collection id, or null for "All my closet". */
  collectionId: string | null;
  /** Display name of the wardrobe, or null for "All my closet". */
  wardrobeName: string | null;
  /** Membership ids, or null for "All my closet". */
  memberIds: Set<string> | null;
  /** The pool restricted to the wardrobe — the input list unchanged when no collection was requested. */
  scopedItems: TItem[];
};

/**
 * Restrict a loaded closet pool to one wardrobe. Pass null/undefined for
 * "All my closet" (no filtering, no extra queries). Throws when the
 * wardrobe no longer exists — a request built against a wardrobe deleted
 * since must fail honestly rather than generate from the wrong pool.
 */
export async function scopeClosetItemsToWardrobe<TItem extends { id: string }>(
  items: TItem[],
  collectionId: string | null | undefined,
  database: AnyVestureDb,
): Promise<WardrobeScope<TItem>> {
  if (!collectionId) {
    return { collectionId: null, wardrobeName: null, memberIds: null, scopedItems: items };
  }
  const [row, memberIds] = await Promise.all([
    getWardrobeCollectionById(collectionId, database),
    getWardrobeCollectionItemIds(collectionId, database),
  ]);
  if (!row) throw new Error('That wardrobe no longer exists.');
  return {
    collectionId,
    wardrobeName: row.name,
    memberIds,
    scopedItems: items.filter((item) => memberIds.has(item.id)),
  };
}

/**
 * Stable prefix — lib/generation-errors.ts matches on it (its header
 * comment explains the known-safe-literal pattern). The classifier pins
 * its own copy of this literal; if this string changes, update the
 * classifier and its test in the same change.
 */
export const WARDROBE_CANNOT_SUPPORT_PREFIX = "This wardrobe can't support that outfit.";

/**
 * Thrown (before any paid AI call) when a chosen wardrobe cannot support
 * the requested generation. The message is user-facing as-is: it names
 * the recovery options — add pieces to the wardrobe, choose a different
 * formality, or use the entire closet — because the service layer cannot
 * offer them as buttons; the generation screen renders this message
 * verbatim via classifyGenerationError (see the WARDROBE_CANNOT_SUPPORT
 * branch there). It contains only the wardrobe name, a tier label, and
 * missing-role words the caller supplies — no provider text, no ids.
 */
export class CollectionCannotSupportError extends Error {
  readonly code = 'WARDROBE_CANNOT_SUPPORT';
  readonly collectionId: string;
  readonly wardrobeName: string;
  constructor(collectionId: string, wardrobeName: string, detail: string) {
    super(
      `${WARDROBE_CANNOT_SUPPORT_PREFIX} ${detail} Add pieces to ${wardrobeName}, choose a different formality, or use your entire closet.`,
    );
    this.name = 'CollectionCannotSupportError';
    this.collectionId = collectionId;
    this.wardrobeName = wardrobeName;
  }
}

/** "shoes" / "shoes and tops" / "shoes, tops, and bottoms" — for the error detail sentence. */
export function humanJoinMissing(labels: string[]): string {
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0]!;
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
}

/**
 * The detail sentence for a tier the wardrobe cannot support:
 * "It has no shoes for a Business outfit." — the caller supplies the
 * missing roles in plain words ("shoes", "key pieces"), never slot ids.
 */
export function tierCannotSupportDetail(tierLabel: string, missingLabels: string[]): string {
  return `It has no ${humanJoinMissing(missingLabels)} for a ${tierLabel} outfit.`;
}
