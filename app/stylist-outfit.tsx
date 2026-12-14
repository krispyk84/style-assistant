import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { StylistOutfitForm } from '@/components/forms/stylist-outfit-form';
import { trackAskStylistStarted } from '@/lib/analytics';

export default function StylistOutfitScreen() {
  useEffect(() => { trackAskStylistStarted(); }, []);

  const { swapDayTitle, swapTripId, swapSavedTripId, swapContextLine, swapClosetOnly } = useLocalSearchParams<{
    /** Set only when launched from a trip day's "Swap outfit" action (see useTripResultsActions.ts's handleSwapOutfit) — pre-seeds the brief/closet-only default from that day. */
    swapDayTitle?: string;
    swapTripId?: string;
    /** Present only if the trip is already saved to the backend — carried through so the eventual return trip (MultiLookResults.tsx's dismissTo) doesn't drop it and force a stale local-storage reload. */
    swapSavedTripId?: string;
    swapContextLine?: string;
    swapClosetOnly?: string;
  }>();

  // The form owns its own AppScreen, title and pinned primary action
  // (Package 03, #46/#55) — the same structure as Style a piece.
  return (
    <StylistOutfitForm
      initialBrief={swapContextLine}
      initialClosetOnly={swapClosetOnly === 'true'}
      swapDayTitle={swapDayTitle}
      swapTripId={swapTripId}
      swapSavedTripId={swapSavedTripId}
    />
  );
}
