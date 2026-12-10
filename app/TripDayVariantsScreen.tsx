import { useMemo } from 'react';
import { View } from 'react-native';

import { OutfitItemThumbnailRow } from '@/components/cards/OutfitItemThumbnailRow';
import { PiecesGrid } from '@/components/outfit-anatomy/PiecesGrid';
import { StylistsNote } from '@/components/outfit-anatomy/StylistsNote';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { ErrorState } from '@/components/ui/error-state';
import { GenerationLoader } from '@/components/ui/generation-loader';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { ScreenHeader } from '@/components/ui/screen-header';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useMatchSensitivity } from '@/hooks/use-match-sensitivity';
import { buildTripDayLabeledPieces } from '@/lib/outfit-piece-display';
import type { TripOutfitDay } from '@/services/trip-outfits';
import type { ClosetItem } from '@/types/closet';
import { useTripDayVariants } from './useTripDayVariants';

export function TripDayVariantsScreen() {
  const { isLoading, errorMessage, variants, closetItems, swappedItems, wardrobeName, selectVariant } = useTripDayVariants();

  if (isLoading) {
    // Canonical generation presentation (GEN_CONSOLIDATION): the variants
    // wait renders the shared GenerationLoader, not the generic
    // LoadingState — the same Orbit, typography, positioning, and wit as
    // every other full-screen generation gate.
    return (
      <AppScreen>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <GenerationLoader status="Styling alternatives." wardrobeName={wardrobeName} />
        </View>
      </AppScreen>
    );
  }

  return (
    <AppScreen scrollable avoidsKeyboard={false}>
      <View style={{ gap: spacing.lg, paddingBottom: spacing.xl }}>
        <ScreenHeader title="Choose a Variant" showBack />

        {swappedItems.length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            <AppText variant="eyebrow" tone="muted">Swapping Out</AppText>
            <OutfitItemThumbnailRow items={swappedItems} />
          </View>
        ) : null}

        {errorMessage ? (
          <ErrorState title="Couldn't generate variants" message={errorMessage} />
        ) : (
          <View style={{ gap: spacing.lg }}>
            <AppText tone="muted">Pick the one you like — the rest of this outfit stays the same.</AppText>
            {variants.map((variant, index) => (
              <VariantCard
                key={`${variant.dayIndex}-${index}`}
                variant={variant}
                closetItems={closetItems}
                onSelect={() => selectVariant(variant)}
              />
            ))}
          </View>
        )}
      </View>
    </AppScreen>
  );
}

function VariantCard({
  variant,
  closetItems,
  onSelect,
}: {
  variant: TripOutfitDay;
  closetItems: ClosetItem[];
  onSelect: () => void;
}) {
  const { theme } = useTheme();
  const sensitivity = useMatchSensitivity();
  // The same LabeledPiece[] the trip day card builds — no second piece
  // resolution. A variant generated from known closet-item ids resolves
  // every slot to a distinct real item (resolveClosetConstrainedPieces);
  // the direct-reference captions apply only when every piece actually
  // resolved, so a variant with an unresolvable id degrades honestly to
  // per-piece "Closet match" / "No closet match" instead of claiming the
  // whole outfit is "From your wardrobe".
  const labeledPieces = useMemo(
    () => buildTripDayLabeledPieces(variant, closetItems, sensitivity),
    [variant, closetItems, sensitivity],
  );
  const isDirectWardrobeReference =
    Boolean(variant.closetItemIds?.length) &&
    labeledPieces.length > 0 &&
    labeledPieces.every((piece) => piece.matchedClosetItem);

  return (
    <PressableScale
      accessibilityLabel={variant.title}
      accessibilityRole="button"
      onPress={onSelect}
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        gap: spacing.md,
        padding: spacing.lg,
      }}>
      <View style={{ gap: 2 }}>
        <AppText variant="sectionHeading">{variant.title}</AppText>
      </View>
      <PiecesGrid pieces={labeledPieces} isDirectWardrobeReference={isDirectWardrobeReference} />
      <StylistsNote whyItWorks={variant.rationale} />
      <PrimaryButton label="Select this outfit" onPress={onSelect} />
    </PressableScale>
  );
}
