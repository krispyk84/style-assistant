import { useState } from 'react';

import type { StylistId } from '@/lib/stylists';
import type { LookTierSlug } from '@/types/look-request';

/** Optional structured occasion guidance for the conversational brief (#53d). */
export const STYLIST_OCCASION_OPTIONS = ['Work', 'Dinner', 'Weekend', 'Event', 'Travel'] as const;
export type StylistOccasion = (typeof STYLIST_OCCASION_OPTIONS)[number];

/**
 * State for the "Ask a stylist" flow's own fields — stylist selection, the
 * freeform brief, optional occasion/formality guidance, and closet
 * sourcing. Anchor-piece state is owned separately by the reused
 * useAnchorItemsForm; this hook only owns what's unique to this flow.
 *
 * Closet-only (D03 / open item O-12): this mode may be exploratory, so it
 * starts OFF unless the route says otherwise — and the form always states
 * the effective sourcing (ClosetSourcingSection). The exact default is
 * Karim's to confirm under O-12.
 */
export function useStylistOutfitForm(options?: { initialBrief?: string; initialClosetOnly?: boolean }) {
  const [stylistId, setStylistId] = useState<StylistId | null>(null);
  const [stylistBrief, setStylistBrief] = useState(options?.initialBrief ?? '');
  const [closetOnly, setClosetOnly] = useState(options?.initialClosetOnly ?? false);
  // Wardrobe scope — null for All my closet. Same rules as Style a piece:
  // a wardrobe implies closet-only; turning closet-only off clears it.
  const [collectionId, setCollectionId] = useState<string | null>(null);
  // Optional guidance (#53d). null formality = the stylist decides from the
  // brief (the pre-Package-03 behaviour); null occasion = none given.
  const [formality, setFormality] = useState<LookTierSlug | null>(null);
  const [occasion, setOccasion] = useState<StylistOccasion | null>(null);
  const [stylistError, setStylistError] = useState<string | null>(null);
  const [briefError, setBriefError] = useState<string | null>(null);

  function selectStylist(id: StylistId) {
    setStylistId(id);
    setStylistError(null);
  }

  function updateBrief(text: string) {
    setStylistBrief(text);
    if (text.trim()) setBriefError(null);
  }

  function toggleClosetOnly() {
    if (closetOnly) setCollectionId(null);
    setClosetOnly((v) => !v);
  }

  function selectCollection(nextCollectionId: string | null) {
    setCollectionId(nextCollectionId);
    if (nextCollectionId) setClosetOnly(true);
  }

  /** Tapping the selected occasion again clears it. */
  function toggleOccasion(next: StylistOccasion) {
    setOccasion((current) => (current === next ? null : next));
  }

  return {
    // State
    stylistId,
    stylistBrief,
    closetOnly,
    collectionId,
    formality,
    occasion,
    stylistError,
    briefError,
    // Setters
    setStylistError,
    setBriefError,
    setFormality,
    setOccasion,
    // Mutations
    selectStylist,
    updateBrief,
    toggleClosetOnly,
    selectCollection,
    toggleOccasion,
  };
}

/**
 * The brief sent to the stylist: the optional occasion as a leading line,
 * then the user's own words, untouched.
 */
export function composeStylistBrief(brief: string, occasion: StylistOccasion | null): string {
  const text = brief.trim();
  return occasion ? `Occasion: ${occasion}.${text ? `\n${text}` : ''}` : text;
}
