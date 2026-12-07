import type { LookAnchorItem } from '@/types/look-request';

// Pure, dependency-free (type-only imports, no RN runtime) so it's directly
// unit-testable without pulling in useStartingPieces' real picker/upload
// hooks — mirrors lib/week-days.ts's precedent for keeping pure logic
// testable under plain vitest.

/**
 * A describe-only draft (or a freshly-opened detail sheet for a new piece)
 * that's closed without ever being given a description or a photo should
 * never become a visible, "populated but empty" Starting Piece — the exact
 * bug this redesign fixes for the old always-present first anchor card.
 */
export function shouldDiscardDraftItem(item: Pick<LookAnchorItem, 'description' | 'image' | 'uploadedImage'> | null | undefined): boolean {
  if (!item) return false;
  return !item.description.trim() && !item.image && !item.uploadedImage;
}
