import { useEffect, useRef, useState } from 'react';

import { useWardrobes } from '@/hooks/use-wardrobes';
import { isAnchorOutsideWardrobe } from '@/lib/wardrobes/anchor-wardrobe-conflict';
import type { ClosetItem } from '@/types/closet';

// Wardrobe-aware generation pass (Dec 2026) — shared by Style a piece
// (useStartingPieces.ts) and Ask a Stylist (useAnchorItemsForm.ts) so both
// forms' closet-anchor pickers respect the selected wardrobe, and both
// surface the SAME pre-generation conflict note, rather than two bespoke
// per-form implementations.
//
// Default behavior once a wardrobe is selected: the closet picker shows
// only that wardrobe's members. "Show all closet items" is an explicit,
// visible escape hatch (never hidden) that reveals the full closet — the
// already-shipped anchor-exception (an anchor from outside the wardrobe is
// allowed; its complements still come from inside the wardrobe) must stay
// reachable, not silently removed by this filtering.
export function useAnchorWardrobeScope(params: {
  collectionId: string | null;
  closetItems: ClosetItem[];
  /** Closet item ids of the currently selected anchor/starting piece(s). */
  anchorClosetItemIds: string[];
}) {
  const { getMemberIds } = useWardrobes();
  const [memberIds, setMemberIds] = useState<Set<string> | null>(null);
  const [showAllCloset, setShowAllCloset] = useState(false);
  const [acknowledgedOutsideWardrobe, setAcknowledgedOutsideWardrobe] = useState(false);

  useEffect(() => {
    if (!params.collectionId) {
      setMemberIds(null);
      return;
    }
    let cancelled = false;
    setMemberIds(null); // clear immediately — never filter against the previous wardrobe's stale ids
    void getMemberIds(params.collectionId).then((ids) => {
      if (!cancelled) setMemberIds(ids);
    });
    return () => {
      cancelled = true;
    };
  }, [params.collectionId, getMemberIds]);

  // A new wardrobe selection starts scoped again — the escape hatch is
  // per-wardrobe, never carried over to a different one.
  useEffect(() => {
    setShowAllCloset(false);
  }, [params.collectionId]);

  const displayedClosetItems =
    !params.collectionId || showAllCloset
      ? params.closetItems
      : params.closetItems.filter((item) => memberIds?.has(item.id) ?? false);

  // Conservative while membership is still loading (memberIds null but a
  // wardrobe IS selected): never flash a conflict note before membership
  // is actually known.
  const isOutsideWardrobe =
    params.collectionId && memberIds ? isAnchorOutsideWardrobe(params.anchorClosetItemIds, memberIds) : false;

  // The acknowledgment is tied to the SPECIFIC conflict (this wardrobe +
  // these anchor ids) — it must never silently cover a different one.
  const conflictKey = `${params.collectionId ?? ''}|${[...params.anchorClosetItemIds].sort().join(',')}`;
  const prevConflictKeyRef = useRef(conflictKey);
  useEffect(() => {
    if (prevConflictKeyRef.current !== conflictKey) {
      prevConflictKeyRef.current = conflictKey;
      setAcknowledgedOutsideWardrobe(false);
    }
  }, [conflictKey]);

  return {
    memberIds,
    displayedClosetItems,
    showAllCloset,
    toggleShowAllCloset: () => setShowAllCloset((v) => !v),
    isOutsideWardrobe,
    acknowledgedOutsideWardrobe,
    acknowledgeOutsideWardrobe: () => setAcknowledgedOutsideWardrobe(true),
  };
}
