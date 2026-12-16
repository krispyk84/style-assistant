import { findBestClosetMatch, getMatchConfidencePercent, matchTierFor, type MatchTier } from '@/lib/closet-match';
import { resolveClosetConstrainedPieces, type LabeledPiece } from '@/lib/outfit-piece-display';
import { resolveDisplayAvailabilityState } from '@/lib/availability/generation-availability-scope';
import { getLocalDayKey } from '@/lib/week-days';
import type { DetailedAvailabilityState } from '@/domain/closet/garment-availability';
import type { ClosetItem } from '@/types/closet';
import type { UploadedImageAsset } from '@/types/media';
import type { LookRecommendation, OutfitPiece } from '@/types/look-request';
import { normalizePiece } from '@/types/look-request';

export type { LabeledPiece };

/** Project Rotation Package 6, enforcement point 2 — see lib/outfit-piece-display.ts's own copy of this helper for the full contract; duplicated rather than exported cross-module since both files treat it as an internal, not-yet-rendered concern. */
function matchedItemAvailabilityState(item: ClosetItem | null): DetailedAvailabilityState | null {
  if (!item) return null;
  const state = resolveDisplayAvailabilityState(item, getLocalDayKey(new Date()));
  return state === 'available' || state === 'unknown-historical-care' ? null : state;
}

/**
 * Extracts the real wardrobe item id out of an anchor's uploaded-image
 * record, but only when it's a direct closet reference ("Style a piece"
 * anchors picked from the existing closet grid are converted to the same
 * `UploadedImageAsset` shape camera/library photos use — see
 * useAnchorItemsForm.ts's handleClosetItemSelected — tagged
 * `storageProvider: 'closet-ref'` specifically so this case can be told
 * apart from an uploaded photo/import). A camera/library/text anchor has no
 * real id to recover here — correctly resolves to `null`, not a fabricated
 * guess.
 */
export function anchorClosetItemIdFrom(uploadedImage?: Pick<UploadedImageAsset, 'id' | 'storageProvider'> | null): string | null {
  return uploadedImage?.storageProvider === 'closet-ref' ? uploadedImage.id : null;
}

// ── Match resolution ───────────────────────────────────────────────────────────

export function resolveMatch(
  piece: OutfitPiece,
  closetItems: ClosetItem[],
  matchMap?: Record<string, ClosetItem | null | false>,
  /** Live match sensitivity (0–100); undefined = the unified default (85 raw). */
  sensitivity?: number,
): { item: ClosetItem | null; confidencePercent: number; matchTier: MatchTier | null } {
  const suggestion = piece.display_name;
  let item: ClosetItem | null;
  if (matchMap && Object.prototype.hasOwnProperty.call(matchMap, suggestion)) {
    const entry = matchMap[suggestion];
    // false = rematch exhausted all candidates — do not fall back to local scoring
    if (entry === false) {
      return { item: null, confidencePercent: 0, matchTier: null };
    }
    item = entry as ClosetItem | null;
  } else {
    // matchMap not yet populated — fall back to local scoring while closet loads
    item = findBestClosetMatch(piece, closetItems, undefined, sensitivity);
  }
  return {
    item,
    confidencePercent: item ? getMatchConfidencePercent(piece, item) : 0,
    // The tier is the local scorer's verdict on this pair — even for an
    // LLM matchMap entry, so a match the local gates reject shows no tier
    // (and falls back to the generic "Closet match" caption) rather than
    // claiming an exactness it did not earn.
    matchTier: item ? matchTierFor(piece, item) : null,
  };
}

// ── Piece list construction ────────────────────────────────────────────────────

export function buildLabeledPieces(
  recommendation: LookRecommendation,
  closetItems: ClosetItem[],
  matchMap?: Record<string, ClosetItem | null | false>,
  anchorDescription?: string,
  anchorClosetItemId?: string | null,
  sensitivity?: number,
): LabeledPiece[] {
  const usedLabels = new Set<string>();

  // The anchor row is emitted ONLY when there is a real starting piece:
  // explicit user text (not a generic fallback) or the recommendation's
  // own anchorItem. Its garment *role* ("Starting piece") is independent
  // of ownership — when the anchor was genuinely selected from the
  // existing closet (anchorClosetItemId set, a direct id, never a fuzzy
  // search), it resolves to that real item here; a camera/library/text
  // anchor correctly stays unmatched rather than guessing from its
  // description or image.
  // Priority: real user text > OpenAI-derived recommendation.anchorItem.
  // The generic fallback strings produced by getCanonicalAnchorDescription for image-only anchors
  // ('Anchor item identified from uploaded image', 'Anchor item not provided') are not useful
  // display text — prefer recommendation.anchorItem which OpenAI fills from the actual image/context.
  const GENERIC_FALLBACKS = ['Anchor item identified from uploaded image', 'Anchor item not provided'];
  const userText = anchorDescription?.trim() ?? '';
  const isGeneric = GENERIC_FALLBACKS.includes(userText);
  const anchorText =
    (userText && !isGeneric)
      ? userText
      : (recommendation.anchorItem?.trim() || '');
  // Note the last fallback is '' (not userText): a generic fallback string
  // ("Anchor item not provided") is not useful display text, and with no
  // real anchorItem either there is simply no starting piece to label —
  // the outfit is unanchored and gets no anchor row at all (03.6 #3).
  const anchorClosetItem = anchorClosetItemId ? closetItems.find((item) => item.id === anchorClosetItemId) ?? null : null;
  // No anchor, no anchor row (03.6 #3): an unanchored outfit — Build from
  // closet, composed from scratch — must not get a fabricated "Starting
  // Piece" row. The pieces grid starts with the real key pieces instead.
  const anchorPiece: LabeledPiece | null = anchorText
    ? {
        label: 'Starting Piece',
        value: anchorText,
        matchedClosetItem: anchorClosetItem,
        confidencePercent: anchorClosetItem ? 100 : 0,
        matchTier: null,
        isAnchor: true,
        matchedItemAvailabilityState: matchedItemAvailabilityState(anchorClosetItem),
      }
    : null;

  // Normalizer used to deduplicate anchor from keyPieces.
  const normStr = (s: string) =>
    s.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const normalizedAnchor = normStr(anchorText);

  // Safety net: skip any keyPiece that duplicates the anchor.
  // The backend already deduplicates (see deduplicateKeyPieces in outfits-response-mapper),
  // but this guards against stale cached responses where the anchor appears in both
  // anchorItem and keyPieces, which would cause it to show up twice in the piece list.
  const keySlots = recommendation.keyPieces
    .filter((piece) => {
      if (!normalizedAnchor) return true;
      const p = normStr(normalizePiece(piece).display_name);
      return !(p.startsWith(normalizedAnchor) || normalizedAnchor.startsWith(p));
    })
    .map((piece, index) => {
      const normalized = normalizePiece(piece);
      return {
        label: uniqueLabel(labelForKeyPiece(normalized, index), usedLabels),
        value: normalized.display_name,
        colorName: normalized.metadata?.color,
        // The piece's real wardrobe id when it was synthesized from a
        // resolved ClosetItem — resolveClosetConstrainedPieces resolves it
        // by direct id instead of fuzzy-matching by title (03.6 #2).
        closetItemId: normalized.metadata?.closetItemId ?? null,
        piece: normalized,
      };
    });

  const shoeSlots = recommendation.shoes.map((shoe, index) => {
    const normalized = normalizePiece(shoe);
    return {
      label: uniqueLabel(index === 0 ? 'Shoes' : `Shoe ${index + 1}`, usedLabels),
      value: normalized.display_name,
      colorName: normalized.metadata?.color,
      closetItemId: normalized.metadata?.closetItemId ?? null,
      piece: normalized,
    };
  });

  const accessorySlots = recommendation.accessories.map((accessory, index) => {
    const normalized = normalizePiece(accessory);
    return {
      label: uniqueLabel(`Accessory ${index + 1}`, usedLabels),
      value: normalized.display_name,
      colorName: normalized.metadata?.color,
      closetItemId: normalized.metadata?.closetItemId ?? null,
      piece: normalized,
    };
  });

  const nonAnchorSlots = [...keySlots, ...shoeSlots, ...accessorySlots];

  // closetOnly recommendations already carry the real ids every piece resolves
  // to — pair against that small known-good set instead of fuzzy-searching the
  // whole closet from scratch (see lib/outfit-piece-display.ts). Freeform
  // recommendations fall back to today's per-piece matchMap/fuzzy matching,
  // which uses the full structured piece (category/color/material) for scoring.
  const resolvedNonAnchor = recommendation.closetItemIds?.length
    ? resolveClosetConstrainedPieces(nonAnchorSlots, recommendation.closetItemIds, closetItems, sensitivity)
    : nonAnchorSlots.map(({ piece, ...slot }) => {
        const { item, confidencePercent, matchTier } = resolveMatch(piece, closetItems, matchMap, sensitivity);
        return { ...slot, matchedClosetItem: item, confidencePercent, matchTier, matchedItemAvailabilityState: matchedItemAvailabilityState(item) };
      });

  return anchorPiece ? [anchorPiece, ...resolvedNonAnchor] : resolvedNonAnchor;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

export function uniqueLabel(baseLabel: string, usedLabels: Set<string>): string {
  if (!usedLabels.has(baseLabel)) {
    usedLabels.add(baseLabel);
    return baseLabel;
  }

  let counter = 2;
  let nextLabel = `${baseLabel} ${counter}`;
  while (usedLabels.has(nextLabel)) {
    counter += 1;
    nextLabel = `${baseLabel} ${counter}`;
  }

  usedLabels.add(nextLabel);
  return nextLabel;
}

export function labelForKeyPiece(piece: OutfitPiece, index: number): string {
  // Use metadata.category when available — no text inference needed
  if (piece.metadata?.category) {
    const cat = piece.metadata.category;
    if (['Suit', 'Blazer', 'Coat', 'Outerwear', 'Overshirt'].includes(cat)) return 'Outerwear';
    if (['Shirt', 'T-Shirt', 'Polo', 'Knitwear', 'Cardigan', 'Hoodie', 'Sweatshirt', 'Tank Top'].includes(cat)) return 'Top';
    if (['Trousers', 'Denim', 'Sweatpants'].includes(cat)) return 'Pants';
    if (['Shorts', 'Swimming Shorts'].includes(cat)) return 'Shorts';
    return cat;
  }

  // Fallback text-based labeling for legacy pieces without metadata
  const norm = piece.display_name.toLowerCase();
  if (/(suit|blazer|jacket|coat|topcoat|overshirt|chore)/.test(norm)) return 'Outerwear';
  if (/(shirt|tee|t-shirt|polo|crewneck|sweater|knit|cardigan|hoodie)/.test(norm)) return 'Top';
  if (/(trouser|pant|pants|jean|denim)/.test(norm)) return 'Pants';
  if (/(shorts)/.test(norm)) return 'Shorts';

  return index === 0 ? 'Piece 1' : `Piece ${index + 1}`;
}
