import { router } from 'expo-router';
import { LayoutAnimation, Platform, UIManager, View } from 'react-native';
import { useEffect, useMemo, useRef, useState } from 'react';

import { FragranceRecommendationCard } from '@/components/cards/FragranceRecommendationCard';
import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { ClosetItemSheet } from '@/components/closet/closet-item-sheet';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { useMatchSensitivity } from '@/hooks/use-match-sensitivity';
import { outfitChatFlow } from '@/lib/outfit-chat-flow';
import { buildTripAnchorsHref } from '@/lib/trip-route';
import { buildTripDayLabeledPieces } from '@/lib/outfit-piece-display';
import type { TripOutfitDay } from '@/services/trip-outfits';
import type { ClosetItem } from '@/types/closet';
import { OutfitActionsAccordion } from './OutfitActionsAccordion';
import { OutfitItemThumbnailRow, type OutfitThumbnailItem } from './OutfitItemThumbnailRow';
import { PiecesGrid } from '@/components/outfit-anatomy/PiecesGrid';
import { StylistsNote } from '@/components/outfit-anatomy/StylistsNote';
import { SwapOutfitChooserSheet, type SwapOutfitWorkflow } from './SwapOutfitChooserSheet';

const MAX_SWAP_SELECTION = 2;

if (Platform.OS === 'android') {
  UIManager.setLayoutAnimationEnabledExperimental?.(true);
}

// ── Day type badge ────────────────────────────────────────────────────────────

const DAY_TYPE_LABELS: Record<TripOutfitDay['dayType'], string> = {
  travel_day:    'Travel',
  sightseeing:   'Sightseeing',
  business:      'Business',
  meeting:       'Meeting',
  dinner_out:    'Dinner',
  beach_pool:    'Beach / Pool',
  adventure:     'Adventure',
  wedding_event: 'Event',
  relaxed:       'Relaxed',
  conference:    'Conference',
};

// ── Component ─────────────────────────────────────────────────────────────────

type Props = {
  day: TripOutfitDay;
  closetItems?: ClosetItem[];
  isRegenerating: boolean;
  onGenerateSketch: () => void;
  onLove: () => void;
  onHate: () => void;
  /** fullCloset days only — tapping a piece becomes a swap selection (max 2) and a "Generate Variants" button appears. */
  onGenerateVariants?: (day: TripOutfitDay, swapItemIds: string[], swappedItems: OutfitThumbnailItem[]) => void;
  /** fullCloset days only — toggles a hat/bag in or out of this day, reloading just this day's item list and sketch. */
  onToggleAccessory?: (day: TripOutfitDay, toggle: { includeHat: boolean; includeBag: boolean }) => void;
  isUpdatingAccessories?: boolean;
  /** fullCloset days only — drops exactly one piece from this day and clears the sketch (the user re-taps Generate Sketch for the new composition). */
  onRemoveFromOutfit?: (day: TripOutfitDay, itemId: string, accessoryState: { includeHat: boolean; includeBag: boolean }) => void;
  /** Replaces this day's entire outfit via Build Around a Piece or Ask a Stylist. */
  onSwapOutfit?: (day: TripOutfitDay, workflow: SwapOutfitWorkflow) => void;
  /** fullCloset days only — resolves a surfaced `pinnedAnchorConflict` by forcing the anchor back in despite reading as unavailable ("Use anyway"). Omit to suppress the conflict notice entirely. */
  onResolveAnchorConflict?: (day: TripOutfitDay) => void;
};

export function TripDayCard({
  day,
  closetItems,
  isRegenerating,
  onGenerateSketch,
  onLove,
  onHate,
  onGenerateVariants,
  onToggleAccessory,
  isUpdatingAccessories = false,
  onRemoveFromOutfit,
  onSwapOutfit,
  onResolveAnchorConflict,
}: Props) {
  const { theme } = useTheme();
  const viewer = useImmersiveViewer();
  const sensitivity = useMatchSensitivity();
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [detailsItemId, setDetailsItemId] = useState<string | null>(null);
  const [swapSheetVisible, setSwapSheetVisible] = useState(false);

  function toggleItemSelected(itemId: string) {
    setSelectedItemIds((current) => {
      if (current.includes(itemId)) return current.filter((id) => id !== itemId);
      if (current.length >= MAX_SWAP_SELECTION) return current;
      return [...current, itemId];
    });
  }

  const dayLabel = new Date(day.date + 'T00:00:00').toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  const hasSketch = day.sketchStatus === 'ready' && !!day.sketchUrl;

  const isLoved = day.feedback === 'love';
  const isHated = day.feedback === 'hate';

  const labeledPieces = useMemo(
    () => buildTripDayLabeledPieces(day, closetItems, sensitivity),
    [day, closetItems, sensitivity],
  );

  // fullCloset days are resolved to real owned items (see Phase 1's
  // resolveClosetConstrainedPieces) — show them as tappable photo thumbnails,
  // matching the closet-outfit-card visual language. Anchor-based days keep
  // the grouped text list since their pieces aren't guaranteed real items.
  const isFullClosetDay = !!day.closetItemIds?.length;
  const closetItemsById = useMemo(() => new Map(closetItems?.map((item) => [item.id, item]) ?? []), [closetItems]);
  const hasHat = (day.closetItemIds ?? []).some((id) => closetItemsById.get(id)?.category === 'Hat');
  const hasBag = (day.closetItemIds ?? []).some((id) => closetItemsById.get(id)?.category === 'Bag');
  // fullCloset days already carry the exact real item ids for every slot
  // (day.closetItemIds) — look those up directly instead of re-deriving them
  // via fuzzy text matching (buildTripDayLabeledPieces/findBestClosetMatch),
  // which can confidently match the wrong item when the closet has two
  // similarly-described pieces (e.g. two navy tops). Direct id lookup can't
  // mismatch: it's the same real item the framework breakdown shows.
  // Small category label per item (e.g. "Footwear") — read directly from the
  // framework breakdown so the label shown on the thumbnail can never
  // disagree with the framework's own slot assignment for that item.
  const labelByItemId = useMemo(() => {
    const map = new Map<string, string>();
    for (const slot of day.framework?.slots ?? []) {
      for (const slotItem of slot.items) map.set(slotItem.closetItemId, slot.label);
    }
    return map;
  }, [day.framework]);

  const thumbnailItems = useMemo(() => {
    if (day.closetItemIds?.length) {
      return day.closetItemIds
        .map((id) => closetItemsById.get(id))
        .filter((item): item is ClosetItem => !!item)
        .map((item) => ({
          id: item.id,
          title: item.title,
          imageUrl: item.sketchImageUrl ?? item.uploadedImageUrl,
          label: labelByItemId.get(item.id),
        }));
    }
    return labeledPieces
      .filter((piece) => piece.matchedClosetItem)
      .map((piece) => ({
        id: piece.matchedClosetItem!.id,
        title: piece.matchedClosetItem!.title,
        imageUrl: piece.matchedClosetItem!.sketchImageUrl ?? piece.matchedClosetItem!.uploadedImageUrl,
        label: piece.label,
      }));
  }, [day.closetItemIds, closetItemsById, labeledPieces, labelByItemId]);

  // Animate layout when sketch becomes ready so the card expands smoothly.
  const prevHasSketch = useRef(hasSketch);
  useEffect(() => {
    if (!prevHasSketch.current && hasSketch) {
      LayoutAnimation.configureNext(
        LayoutAnimation.create(320, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity),
      );
    }
    prevHasSketch.current = hasSketch;
  }, [hasSketch]);

  // A swap (Generate Variants) or a removal replaces this day's item ids —
  // a selection made before that (e.g. the swapped-out shoe) no longer
  // matches any current thumbnail, so no thumbnail highlights, but the
  // stale id count still passed selectedItemIds.length === 1, leaving
  // "Remove from Outfit"/"See Item Details" visibly rendered with nothing
  // selected. Clear the selection whenever the underlying item set changes.
  const closetItemIdsKey = (day.closetItemIds ?? []).join(',');
  useEffect(() => {
    setSelectedItemIds([]);
    setDetailsItemId(null);
  }, [closetItemIdsKey]);

  const detailsItem = detailsItemId ? closetItemsById.get(detailsItemId) ?? null : null;

  return (
    <>
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        overflow: 'hidden',
      }}>

      <GeneratedSketchPanel
        mode="compact"
        status={day.sketchStatus}
        imageUrl={day.sketchUrl}
        aspectRatio={1024 / 1536}
        resizeMode="cover"
        isRegenerating={isRegenerating}
        onAction={onGenerateSketch}
        regeneratingLabel="Finding a new outfit."
        imageAccessibilityLabel={day.title}
        onPressImage={
          hasSketch && day.sketchUrl
            ? () =>
                viewer.open({
                  looks: [
                    {
                      id: day.date,
                      imageUrl: day.sketchUrl!,
                      accessibilityLabel: day.title,
                      detail: {
                        title: day.title,
                        subtitle: DAY_TYPE_LABELS[day.dayType] ?? day.dayType,
                        whyItWorks: day.rationale,
                      },
                      actions: [
                        ...(onSwapOutfit ? [{ key: 'swap', label: 'Swap outfit', icon: 'swap' as const, onPress: () => setSwapSheetVisible(true) }] : []),
                        { key: 'redo-sketch', label: 'Redo sketch', icon: 'sparkles' as const, onPress: onGenerateSketch },
                      ],
                    },
                  ],
                  // This card already renders its own full pieces/rationale
                  // right below — "Outfit details" from the viewer should
                  // just dismiss back onto it, never push a duplicate.
                  openedFromLookIds: [day.date],
                })
            : undefined
        }
      />

      {/* ── Content ──────────────────────────────────────────────────────── */}
      <View style={{ gap: spacing.md, padding: spacing.lg }}>

        {/* Day header */}
        <View style={{ gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText tone="muted" variant="label">
              {dayLabel}
            </AppText>
            <View
              style={{
                backgroundColor: theme.colors.subtleSurface,
                borderRadius: radius.pill,
                paddingHorizontal: spacing.sm,
                paddingVertical: 3,
              }}>
              <AppText tone="muted" variant="caption">
                {DAY_TYPE_LABELS[day.dayType] ?? day.dayType}
              </AppText>
            </View>
          </View>
          <AppText variant="sectionHeading">{day.title}</AppText>
        </View>

        {/* Project Rotation Package 7A — a pinned "definitely bring" anchor
            that couldn't be used for this day's date. Never silent: a
            restrained notice plus two concrete actions, matching Week's
            own availability-conflict notice in spirit (informational,
            non-destructive) but with real resolution actions since this
            conflict blocks a specific, user-chosen anchor rather than
            merely flagging a planned outfit. */}
        {day.pinnedAnchorConflict && onResolveAnchorConflict ? (
          <View style={{ gap: spacing.xs, paddingVertical: spacing.xs }}>
            <AppText tone="muted" variant="metadata">
              {`"${day.pinnedAnchorConflict.label}" may not be available by this day — it wasn't pinned in.`}
            </AppText>
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <PressableScale onPress={() => onResolveAnchorConflict(day)} disabled={isRegenerating}>
                <AppText variant="link">Use anyway</AppText>
              </PressableScale>
              <PressableScale onPress={() => router.push(buildTripAnchorsHref('fullCloset'))} disabled={isRegenerating}>
                <AppText variant="link">Edit anchors</AppText>
              </PressableScale>
            </View>
          </View>
        ) : null}

        {/* Outfit pieces */}
        {isFullClosetDay ? (
          <View style={{ gap: spacing.xs }}>
            <OutfitItemThumbnailRow
              items={thumbnailItems}
              selectedItemIds={onGenerateVariants ? selectedItemIds : undefined}
              onToggleSelect={onGenerateVariants ? toggleItemSelected : undefined}
            />
            {onGenerateVariants ? (
              <>
                <AppText tone="subtle" variant="metadata">
                  {selectedItemIds.length === 0
                    ? 'Tap 1-2 pieces above to swap — everything else stays the same.'
                    : `Swapping ${selectedItemIds.length} piece${selectedItemIds.length === 1 ? '' : 's'} — the rest of this outfit stays the same.`}
                </AppText>
                {selectedItemIds.length > 0 ? (
                  <PrimaryButton
                    label="Generate Variants"
                    variant="secondary"
                    onPress={() => onGenerateVariants(day, selectedItemIds, thumbnailItems.filter((item) => selectedItemIds.includes(item.id)))}
                  />
                ) : null}
                {selectedItemIds.length === 1 ? (
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    {onRemoveFromOutfit ? (
                      <PrimaryButton
                        label="Remove from Outfit"
                        variant="secondary"
                        containerStyle={{ flex: 1 }}
                        onPress={() => {
                          const itemId = selectedItemIds[0]!;
                          const removedItem = closetItemsById.get(itemId);
                          onRemoveFromOutfit(day, itemId, {
                            includeHat: hasHat && removedItem?.category !== 'Hat',
                            includeBag: hasBag && removedItem?.category !== 'Bag',
                          });
                          setSelectedItemIds([]);
                        }}
                      />
                    ) : null}
                    <PrimaryButton
                      label="See Item Details"
                      variant="secondary"
                      containerStyle={{ flex: 1 }}
                      onPress={() => setDetailsItemId(selectedItemIds[0]!)}
                    />
                  </View>
                ) : null}
              </>
            ) : null}

            {onToggleAccessory ? (
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <PressableScale
                  accessibilityLabel={hasHat ? 'Hat added' : 'Add hat'}
                  accessibilityRole="button"
                  disabled={isUpdatingAccessories}
                  onPress={() => onToggleAccessory(day, { includeHat: !hasHat, includeBag: hasBag })}
                  containerStyle={{ opacity: isUpdatingAccessories ? 0.5 : 1 }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    backgroundColor: hasHat ? theme.colors.text : theme.colors.subtleSurface,
                    borderRadius: radius.pill,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.xs + 1,
                  }}>
                  <AppIcon
                    name={hasHat ? 'check-circle' : 'add-circle'}
                    color={hasHat ? theme.colors.inverseText : theme.colors.subtleText}
                    size={13}
                  />
                  <AppText
                    variant="metadata"
                    style={{
                      color: hasHat ? theme.colors.inverseText : theme.colors.subtleText,
                      fontFamily: theme.fonts.sansMedium,
                    }}>
                    {hasHat ? 'Hat added' : 'Add hat'}
                  </AppText>
                </PressableScale>
                <PressableScale
                  accessibilityLabel={hasBag ? 'Bag added' : 'Add bag'}
                  accessibilityRole="button"
                  disabled={isUpdatingAccessories}
                  onPress={() => onToggleAccessory(day, { includeHat: hasHat, includeBag: !hasBag })}
                  containerStyle={{ opacity: isUpdatingAccessories ? 0.5 : 1 }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    backgroundColor: hasBag ? theme.colors.text : theme.colors.subtleSurface,
                    borderRadius: radius.pill,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.xs + 1,
                  }}>
                  <AppIcon
                    name={hasBag ? 'check-circle' : 'add-circle'}
                    color={hasBag ? theme.colors.inverseText : theme.colors.subtleText}
                    size={13}
                  />
                  <AppText
                    variant="metadata"
                    style={{
                      color: hasBag ? theme.colors.inverseText : theme.colors.subtleText,
                      fontFamily: theme.fonts.sansMedium,
                    }}>
                    {hasBag ? 'Bag added' : 'Add bag'}
                  </AppText>
                </PressableScale>
              </View>
            ) : null}
          </View>
        ) : (
          <PiecesGrid pieces={labeledPieces} />
        )}

        {/* The stylist's note — after the pieces, per the Anatomy hierarchy
            (illustration → title → pieces → note → actions). The rationale
            used to sit in the header above the pieces as plain muted text;
            StylistsNote is the shared presentation (first-sentence excerpt +
            "Read more" when there is more), and it renders nothing when the
            day carries no rationale. */}
        <StylistsNote whyItWorks={day.rationale} />

        {/* Context tags */}
        {(day.contextTags ?? []).length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {day.contextTags.map((tag) => (
              <View
                key={tag}
                style={{
                  backgroundColor: theme.colors.subtleSurface,
                  borderRadius: radius.pill,
                  paddingHorizontal: spacing.sm,
                  paddingVertical: 3,
                }}>
                <AppText tone="muted" variant="caption">{tag}</AppText>
              </View>
            ))}
          </View>
        )}

        {day.fragranceRecommendations?.length ? (
          <FragranceRecommendationCard recommendations={day.fragranceRecommendations} />
        ) : null}

        {/* Love / Hate — always visible */}
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
          <PressableScale
            accessibilityLabel="Love it"
            accessibilityRole="button"
            accessibilityState={{ selected: isLoved }}
            onPress={onLove}
            disabled={isRegenerating}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              backgroundColor: isLoved ? theme.colors.text : theme.colors.subtleSurface,
              borderRadius: radius.pill,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs + 1,
            }}>
            <AppIcon
              name="heart"
              color={isLoved ? theme.colors.inverseText : theme.colors.subtleText}
              size={13}
            />
            <AppText
              variant="metadata"
              style={{
                color: isLoved ? theme.colors.inverseText : theme.colors.subtleText,
                fontFamily: theme.fonts.sansMedium,
              }}>
              Love it
            </AppText>
          </PressableScale>

          <PressableScale
            accessibilityLabel="Not for me"
            accessibilityRole="button"
            accessibilityState={{ selected: isHated }}
            onPress={onHate}
            disabled={isRegenerating}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              backgroundColor: isHated ? theme.colors.text : theme.colors.subtleSurface,
              borderRadius: radius.pill,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs + 1,
            }}>
            <AppIcon
              name="thumbs-down"
              color={isHated ? theme.colors.inverseText : theme.colors.subtleText}
              size={13}
            />
            <AppText
              variant="metadata"
              style={{
                color: isHated ? theme.colors.inverseText : theme.colors.subtleText,
                fontFamily: theme.fonts.sansMedium,
              }}>
              Not for me
            </AppText>
          </PressableScale>
        </View>

        <OutfitActionsAccordion>
          {hasSketch ? (
            <PressableScale
              accessibilityLabel="Redo sketch"
              accessibilityRole="button"
              onPress={onGenerateSketch}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <AppIcon name="sparkles" color={theme.colors.accent} size={11} />
              <AppText variant="caption" style={{ color: theme.colors.accent }}>
                Redo sketch
              </AppText>
            </PressableScale>
          ) : null}

          <PressableScale
            accessibilityLabel="Ask Questions"
            accessibilityRole="button"
            onPress={() => {
              outfitChatFlow.setPendingContext({
                outfitTitle: day.title,
                keyPieces: day.pieces,
                shoes: [day.shoes],
                accessories: [...(day.bag ? [day.bag] : []), ...day.accessories],
                whyItWorks: day.rationale,
                sketchImageUrl: day.sketchUrl,
              });
              router.push('/outfit-chat');
            }}
            style={{
              alignItems: 'center',
              borderColor: theme.colors.border,
              borderRadius: radius.pill,
              borderWidth: 1,
              flexDirection: 'row',
              gap: spacing.xs,
              justifyContent: 'center',
              minHeight: 44,
              paddingHorizontal: spacing.md,
            }}>
            <AppIcon color={theme.colors.text} name="chat" size={16} />
            <AppText variant="label">Ask Questions</AppText>
          </PressableScale>

          {onSwapOutfit ? (
            <PressableScale
              accessibilityLabel="Swap outfit"
              accessibilityRole="button"
              onPress={() => setSwapSheetVisible(true)}
              style={{
                alignItems: 'center',
                borderColor: theme.colors.border,
                borderRadius: radius.pill,
                borderWidth: 1,
                flexDirection: 'row',
                gap: spacing.xs,
                justifyContent: 'center',
                minHeight: 44,
                paddingHorizontal: spacing.md,
              }}>
              <AppIcon color={theme.colors.text} name="swap" size={16} />
              <AppText variant="label">Swap outfit</AppText>
            </PressableScale>
          ) : null}
        </OutfitActionsAccordion>
      </View>
    </View>
    {detailsItemId ? (
      <ClosetItemSheet
        item={detailsItem}
        suggestion={labelByItemId.get(detailsItemId) ?? detailsItem?.title ?? ''}
        onClose={() => setDetailsItemId(null)}
      />
    ) : null}
    <SwapOutfitChooserSheet
      visible={swapSheetVisible}
      onPick={(workflow) => onSwapOutfit?.(day, workflow)}
      onDismiss={() => setSwapSheetVisible(false)}
    />
    </>
  );
}
