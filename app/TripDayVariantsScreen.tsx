import { useMemo } from 'react';
import { View } from 'react-native';

import { OutfitItemThumbnailRow } from '@/components/cards/OutfitItemThumbnailRow';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { ScreenHeader } from '@/components/ui/screen-header';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { buildTripDayLabeledPieces } from '@/lib/outfit-piece-display';
import type { TripOutfitDay } from '@/services/trip-outfits';
import type { ClosetItem } from '@/types/closet';
import { useTripDayVariants } from './useTripDayVariants';

export function TripDayVariantsScreen() {
  const { isLoading, errorMessage, variants, closetItems, swappedItems, selectVariant } = useTripDayVariants();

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

        {isLoading ? (
          <View style={{ paddingVertical: spacing.md }}>
            <LoadingState label="Styling alternatives." />
          </View>
        ) : errorMessage ? (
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
  // Direct id lookup, not fuzzy text matching — variant.closetItemIds already
  // carries the exact real item ids for every slot, and fuzzy-matching plain
  // descriptions back against the closet can confidently pick the wrong item
  // when two owned pieces are similarly described (e.g. two navy tops).
  const items = useMemo(() => {
    if (variant.closetItemIds?.length) {
      const closetItemsById = new Map(closetItems.map((item) => [item.id, item]));
      return variant.closetItemIds
        .map((id) => closetItemsById.get(id))
        .filter((item): item is ClosetItem => !!item)
        .map((item) => ({
          id: item.id,
          title: item.title,
          imageUrl: item.sketchImageUrl ?? item.uploadedImageUrl,
        }));
    }
    return buildTripDayLabeledPieces(variant, closetItems)
      .filter((piece) => piece.matchedClosetItem)
      .map((piece) => ({
        id: piece.matchedClosetItem!.id,
        title: piece.matchedClosetItem!.title,
        imageUrl: piece.matchedClosetItem!.sketchImageUrl ?? piece.matchedClosetItem!.uploadedImageUrl,
      }));
  }, [variant, closetItems]);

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
        <AppText tone="muted" variant="secondaryBody">{variant.rationale}</AppText>
      </View>
      <OutfitItemThumbnailRow items={items} />
      <PrimaryButton label="Select this outfit" onPress={onSelect} />
    </PressableScale>
  );
}
