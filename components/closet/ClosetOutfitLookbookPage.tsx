import { useMemo, useState } from 'react';

import { LookResultCardView } from '@/components/cards/LookResultCardView';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { buildOutfitHeadline, buildSecondOpinionSubjectFromClosetOutfit } from '@/lib/outfit-utils';
import { buildLookRecommendationFromClosetOutfit } from '@/lib/closet-outfit-to-recommendation';
import type { ClosetGeneratedOutfit } from '@/types/api';
import type { LookTierSlug } from '@/types/look-request';
import { ClosetOutfitCustomizeSheet } from './ClosetOutfitCustomizeSheet';

// ── One page of the editorial lookbook ───────────────────────────────────────
//
// The Wardrobe Edit, Part V: Build from closet retires its own
// ClosetOutfitCard/ClosetOutfitDetailModal and renders through the same
// canonical LookResultCardView every other creation method uses, via
// lib/closet-outfit-to-recommendation.ts's adapter. This page IS the full
// "Outfit Details" experience already (pieces grid, stylist note, actions,
// Review my outfit) — there is no separate detail screen to tap through to,
// consistent with every other LookResultCardView caller in the app.

type Props = {
  outfit: ClosetGeneratedOutfit;
  formality: LookTierSlug;
  /** "From <wardrobe>" provenance tags, resolved by the caller. */
  metadataTags?: string[];
  isSaved: boolean;
  isSaving: boolean;
  onSave: () => void;
  onAddToWeek: () => void;
  onFeedback: (value: 'love' | 'hate') => void;
  onSecondOpinion: () => void;
  isUpdatingAccessories: boolean;
  onToggleHat: () => void;
  onToggleBag: () => void;
  onGenerateVariants: (selectedItemIds: string[]) => void;
};

export function ClosetOutfitLookbookPage({
  outfit,
  formality,
  metadataTags,
  isSaved,
  isSaving,
  onSave,
  onAddToWeek,
  onFeedback,
  onSecondOpinion,
  isUpdatingAccessories,
  onToggleHat,
  onToggleBag,
  onGenerateVariants,
}: Props) {
  const viewer = useImmersiveViewer();
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);

  const recommendation = useMemo(() => buildLookRecommendationFromClosetOutfit(outfit, formality), [outfit, formality]);
  const editorialTitle = useMemo(() => buildOutfitHeadline(recommendation), [recommendation]);

  return (
    <>
      <LookResultCardView
        recommendation={recommendation}
        metadataTags={metadataTags}
        detailHref={{
          pathname: '/selfie-review',
          params: { requestId: outfit.id, tier: formality, outfitTitle: outfit.title, anchorItemDescription: recommendation.anchorItem },
        }}
        isSaved={isSaved}
        isSaving={isSaving}
        onSave={onSave}
        onAddToWeek={onAddToWeek}
        closetItems={outfit.items}
        outfitFeedback={outfit.feedback}
        onOutfitFeedback={onFeedback}
        onSecondOpinion={onSecondOpinion}
        onViewImage={
          outfit.sketchImageUrl
            ? () =>
                viewer.open({
                  looks: [
                    {
                      id: outfit.id,
                      imageUrl: outfit.sketchImageUrl!,
                      accessibilityLabel: editorialTitle,
                      detail: { title: editorialTitle, subtitle: `${formality} · from your closet`, whyItWorks: outfit.whyItWorks },
                    },
                  ],
                  // This page already IS the look's full canonical Outfit
                  // Details — the viewer's own "Outfit details" action just
                  // dismisses back to it rather than navigating anywhere.
                  openedFromLookIds: [outfit.id],
                })
            : undefined
        }
        onCustomize={() => setIsCustomizeOpen(true)}
      />

      {isCustomizeOpen ? (
        <ClosetOutfitCustomizeSheet
          outfit={outfit}
          isUpdatingAccessories={isUpdatingAccessories}
          onToggleHat={onToggleHat}
          onToggleBag={onToggleBag}
          onGenerateVariants={onGenerateVariants}
          onClose={() => setIsCustomizeOpen(false)}
        />
      ) : null}
    </>
  );
}
