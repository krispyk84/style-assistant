import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { CreateLookRequestForm } from '@/components/forms/create-look-request-form';
import { buildAnchorItemsFromClosetParams } from '@/components/forms/createLookRequest-mappers';
import { trackCreateLookStarted } from '@/lib/analytics';
import { LOOK_TIER_OPTIONS, type LookTierSlug } from '@/types/look-request';

export default function CreateLookScreen() {
  useEffect(() => { trackCreateLookStarted(); }, []);

  const {
    closetItemId, closetItemTitle, closetItemImageUrl, closetItemFitStatus, closetOnly, collectionId, fresh,
    swapDayTitle, swapTripId, swapSavedTripId, swapContextLine, swapClosetOnly, swapFormality,
  } = useLocalSearchParams<{
    closetItemId?: string;
    closetItemTitle?: string;
    closetItemImageUrl?: string;
    closetItemFitStatus?: string;
    /** Set by the "Build Around a Piece" link inside the Build From My Closet modal, so the form opens with "Pair only items from my closet" already on — keeping that flow's "entirely from your closet" promise true. */
    closetOnly?: string;
    /** Wardrobe-aware generation pass (Dec 2026): set when entering from a wardrobe-scoped Closet view (app/(app)/closet.tsx's activeWardrobeId) — auto-selects that wardrobe, overriding the remembered default. */
    collectionId?: string;
    fresh?: string;
    /** Set only when launched from a trip day's "Swap outfit" action (see useTripResultsActions.ts's handleSwapOutfit) — locks the tier and pre-seeds context/closet-only from that day. */
    swapDayTitle?: string;
    swapTripId?: string;
    /** Present only if the trip is already saved to the backend — carried through so the eventual return trip (MultiLookResults.tsx's dismissTo) doesn't drop it and force a stale local-storage reload. */
    swapSavedTripId?: string;
    swapContextLine?: string;
    swapClosetOnly?: string;
    swapFormality?: string;
  }>();

  const anchorItems = buildAnchorItemsFromClosetParams({
    closetItemId,
    closetItemTitle,
    closetItemImageUrl,
    closetItemFitStatus,
  });

  const lockedTier: LookTierSlug | undefined =
    swapFormality && LOOK_TIER_OPTIONS.includes(swapFormality as LookTierSlug) ? (swapFormality as LookTierSlug) : undefined;

  // Only a genuinely fresh brief (no swap, no "build around this closet
  // piece" deep link) should adopt the last-remembered formality
  // choice — both of those other entry points already set their own
  // deliberate values from the route, which must never be silently clobbered.
  const rememberDefaults = !swapDayTitle && !closetItemId;

  return (
    <CreateLookRequestForm
      key={swapDayTitle ? `swap-${swapDayTitle}` : closetItemId ? `anchor-${closetItemId}` : `fresh-${fresh ?? 'default'}`}
      initialValue={{
        anchorItems,
        anchorItemDescription: closetItemTitle ?? '',
        vibeKeywords: '',
        anchorImage: null,
        uploadedAnchorImage: null,
        photoPending: false,
        selectedTiers: lockedTier ? [lockedTier] : ['smart-casual'],
        weatherContext: null,
        // D03 (Project Swiss Package 03, #52): Style a piece prioritizes
        // owned pieces — closet-only starts ON for every non-swap entry
        // unless the route explicitly says 'false'. A trip-day swap (Trips,
        // an unreviewed surface) keeps the day's own value exactly as before.
        closetOnly: swapDayTitle ? swapClosetOnly === 'true' : closetOnly !== 'false',
        collectionId: collectionId ?? null,
        additionalDetails: swapContextLine,
      }}
      lockedTier={lockedTier}
      swapDayTitle={swapDayTitle}
      swapTripId={swapTripId}
      swapSavedTripId={swapSavedTripId}
      rememberDefaults={rememberDefaults}
    />
  );
}
