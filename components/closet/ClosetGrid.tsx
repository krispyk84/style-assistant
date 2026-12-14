import { Image } from 'expo-image';
import React, { useState } from 'react';
import { ScrollView, View, type ImageStyle, type StyleProp } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { ClosetItemActionsSheet, type ClosetItemAction } from './ClosetItemActionsSheet';
import { motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { ClosetItem } from '@/types/closet';
import { displayBrand } from '@/lib/brand-display';
import { sketchImageUrlForTile, uploadedImageUrlForTile, withCacheBust } from '@/lib/closet-item-images';
import { compactClosetCaption } from '@/lib/closet-caption';
import { COLUMN_COUNT, type ClosetRow } from '@/app/(app)/closet-grid-utils';

// ── Row separator ─────────────────────────────────────────────────────────────

export const ClosetGridRowSeparator = () => <View style={{ height: spacing.sm }} />;

// ── Grid row ──────────────────────────────────────────────────────────────────
// Explicit paired rows (DESIGN.md → The Anatomy of a Look → Grid layout):
// three `flex: 1` cells sharing a row with a `gap` between them, never a
// single `flexWrap` container of percentage-width tiles (that construction
// silently overflows -- the D20 class of bug). A short final row gets
// invisible `flex: 1` spacers so its tiles keep ordinary grid positions.

type ClosetGridRowProps = {
  row: ClosetRow;
  cellWidth: number;
  /** Columns in the grid — a short final row gets (columnCount - row.length) invisible spacers. */
  columnCount?: number;
  onPressItem: (item: ClosetItem) => void;
  /** Tile long-press menu (CP04) — Edit opens the item sheet in edit mode. */
  onEditItem?: (item: ClosetItem) => void;
  /** Tile long-press menu (CP04) — Pair enters pair-select mode with the item already selected. */
  onPairItem?: (item: ClosetItem) => void;
  /** Tile long-press menu (Package 05 — #43) — opens the Style a piece configuration with this piece as the starting piece. Never generates. */
  onBuildAroundItem?: (item: ClosetItem) => void;
  /** Tile long-press menu (Package 05 — #43) — opens this piece's wardrobe-membership sheet. */
  onItemWardrobes?: (item: ClosetItem) => void;
  /**
   * Package 05 — #26: at the dense 4-column grid the tile caption shows the
   * deterministic short display name (lib/garment-display-name.ts) so more
   * of the name survives two lines. Opt-in; the full stored title is kept
   * in the accessibility label and everywhere else.
   */
  compactCaptions?: boolean;
  /** When set, tapping an item toggles selection instead of opening it — used by the pairing flow. */
  isSelectMode?: boolean;
  selectedItemIds?: Set<string>;
  onToggleSelect?: (item: ClosetItem) => void;
  /**
   * F2 — existing members of the bulk-assignment destination. A member
   * tile is marked and non-selectable (it renders the member caption and
   * no selection circle). Only set in bulk mode; undefined otherwise.
   */
  memberItemIds?: Set<string>;
  /** Caption for a member tile, e.g. "Already in Business wardrobe". */
  memberLabel?: string;
  /**
   * F3 — bulk-mode context for the tile's accessibility hint: in bulk
   * mode the hint names the wardrobe ("Activate to add to Business
   * wardrobe."), never "pairing". Only set in bulk mode.
   */
  isBulkSelectMode?: boolean;
  bulkTargetWardrobeName?: string | null;
};

export const ClosetGridRow = React.memo(function ClosetGridRow({ row, cellWidth, columnCount = COLUMN_COUNT, onPressItem, onEditItem, onPairItem, onBuildAroundItem, onItemWardrobes, compactCaptions, isSelectMode, selectedItemIds, onToggleSelect, memberItemIds, memberLabel, isBulkSelectMode, bulkTargetWardrobeName }: ClosetGridRowProps) {
  // Defensive, same crash shape as rowKeyForIndex: a non-array row (stale
  // token after a density re-chunk) renders nothing instead of throwing in
  // row.map.
  if (!Array.isArray(row)) return null;
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
      {row.map((item) => (
        <ClosetGridItem
          key={item.id}
          item={item}
          cellWidth={cellWidth}
          onPress={onPressItem}
          onEditItem={onEditItem}
          onPairItem={onPairItem}
          onBuildAroundItem={onBuildAroundItem}
          onItemWardrobes={onItemWardrobes}
          compactCaptions={compactCaptions}
          isSelectMode={isSelectMode}
          isSelected={selectedItemIds?.has(item.id) ?? false}
          onToggleSelect={onToggleSelect}
          isMember={memberItemIds?.has(item.id) ?? false}
          memberLabel={memberLabel}
          isBulkSelectMode={isBulkSelectMode}
          bulkTargetWardrobeName={bulkTargetWardrobeName}
        />
      ))}
      {row.length < columnCount
        ? Array.from({ length: columnCount - row.length }).map((_, i) => (
            <View key={`empty-${i}`} style={{ flex: 1 }} />
          ))
        : null}
    </View>
  );
});

// ── Resilient tile image ────────────────────────────────────────────────────
// Renders the 400px thumbnail when one exists; if the thumbnail fails to
// load (missing/corrupt file on disk), falls back to the full-resolution
// image; if that fails too, reports exhaustion so the tile shows its
// placeholder instead of a blank frame. Call sites key this by item id +
// kind, so the fallback state resets when the tile is reused for another
// item. A missing/corrupt garment image must never crash the Closet —
// it degrades to the placeholder icon, exactly like an item with no image.

function ResilientTileImage({
  thumbnailUrl,
  fullUrl,
  style,
  onExhausted,
}: {
  thumbnailUrl: string | null;
  fullUrl: string | null;
  style: StyleProp<ImageStyle>;
  onExhausted: () => void;
}) {
  const [src, setSrc] = useState<string | null>(thumbnailUrl ?? fullUrl);
  const [fellBackToFull, setFellBackToFull] = useState(false);
  if (!src) return null;
  return (
    <Image
      contentFit="cover"
      source={{ uri: src }}
      transition={motion.duration.crossfade}
      style={style}
      onError={() => {
        if (!fellBackToFull && fullUrl && src !== fullUrl) {
          setFellBackToFull(true);
          setSrc(fullUrl);
        } else {
          setSrc(null);
          onExhausted();
        }
      }}
    />
  );
}

// ── Grid item ─────────────────────────────────────────────────────────────────

type ClosetGridItemProps = {
  item: ClosetItem;
  cellWidth: number;
  onPress: (item: ClosetItem) => void;
  /** Tile long-press menu (CP04) — Edit opens the item sheet in edit mode. */
  onEditItem?: (item: ClosetItem) => void;
  /** Tile long-press menu (CP04) — Pair enters pair-select mode with the item already selected. */
  onPairItem?: (item: ClosetItem) => void;
  onBuildAroundItem?: (item: ClosetItem) => void;
  onItemWardrobes?: (item: ClosetItem) => void;
  compactCaptions?: boolean;
  isSelectMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (item: ClosetItem) => void;
  /** F2 — an existing member of the bulk destination: marked and
   * non-selectable. Tapping does nothing; no selection circle renders. */
  isMember?: boolean;
  /** Caption for a member tile, e.g. "Already in Business wardrobe". */
  memberLabel?: string;
  /** F3 — bulk-mode context for the accessibility hint (wardrobe
   * wording, never "pairing"). */
  isBulkSelectMode?: boolean;
  bulkTargetWardrobeName?: string | null;
};

const ClosetGridItem = React.memo(function ClosetGridItem({ item, cellWidth, onPress, onEditItem, onPairItem, onBuildAroundItem, onItemWardrobes, compactCaptions, isSelectMode, isSelected, onToggleSelect, isMember, memberLabel, isBulkSelectMode, bulkTargetWardrobeName }: ClosetGridItemProps) {
  const { theme } = useTheme();
  // Thumbnail-first: the 400px thumbnail when one is stored, else the
  // full-resolution image (lib/closet-item-images.ts). The paging strip
  // below still shows sketch then uploaded — both as thumbnails.
  const sketchUri = sketchImageUrlForTile(item);
  const uploadedUri = uploadedImageUrlForTile(item);
  // A page whose thumbnail AND full image both failed to load is treated
  // as absent (placeholder icon / single surviving page), never a blank
  // frame and never a throw.
  const [sketchExhausted, setSketchExhausted] = useState(false);
  const [uploadedExhausted, setUploadedExhausted] = useState(false);
  const sketchAvailable = Boolean(sketchUri) && !sketchExhausted;
  const uploadedAvailable = Boolean(uploadedUri) && !uploadedExhausted;
  const hasBoth = sketchAvailable && uploadedAvailable;
  const primaryUri = sketchAvailable ? sketchUri : uploadedAvailable ? uploadedUri : null;
  // The tile's inner width: the cell minus its 1pt border on each side.
  // The paging ScrollView and its pages are sized to this, not the full
  // cell, so the second page is never clipped by the border.
  const innerWidth = Math.max(0, cellWidth - 2);
  // Brand in its canonical display form (#36 code side); stored value untouched.
  const brand = displayBrand(item.brand);
  const accessibilityLabel = isMember && memberLabel
    ? brand
      ? `${item.title}, ${brand}, ${memberLabel}`
      : `${item.title}, ${memberLabel}`
    : brand
      ? `${item.title}, ${brand}`
      : item.title;
  // #26: the dense grid's caption uses the deterministic short name; the
  // accessibility label above always carries the full stored title.
  const captionTitle = compactCaptions ? compactClosetCaption(item.title) : item.title;
  // Long-press menu (CP04) — same per-tile pattern as WeekDayCard's
  // ellipsis menu: the tile owns its own open state and mounts the sheet
  // only while open. No long-press in pair-select mode: there the tile's
  // job is selection, and the pairing bar is the affordance.
  //
  // Order (Project Swiss Package 05 — #43, reviewer's hierarchy): styling
  // first, then wardrobe organization, then editing, then the specialised
  // pairing task. No "View details" — a plain tap already opens the item.
  // No destructive action, ever: Remove from closet lives only behind the
  // item detail's own More menu with its confirmation. "Build around this"
  // opens the Style a piece configuration; it never starts generation.
  const [menuVisible, setMenuVisible] = useState(false);
  const menuActions: ClosetItemAction[] = [
    ...(onBuildAroundItem ? [{ key: 'build', label: 'Build around this', icon: 'shirt' as const, onPress: () => onBuildAroundItem(item) }] : []),
    ...(onItemWardrobes ? [{ key: 'wardrobes', label: 'Wardrobes', icon: 'archive' as const, onPress: () => onItemWardrobes(item) }] : []),
    ...(onEditItem ? [{ key: 'edit', label: 'Edit details', icon: 'pencil' as const, onPress: () => onEditItem(item) }] : []),
    ...(onPairItem ? [{ key: 'pair', label: 'Pair with another item', icon: 'add-circle' as const, onPress: () => onPairItem(item) }] : []),
  ];
  const hasMenu = menuActions.length > 0;

  return (
    <>
    <View style={{ flex: 1 }}>
      <PressableScale
        style={{ flex: 1, gap: spacing.xs }}
        testID={`closet-tile-${item.id}`}
        onPress={() => {
          // F2 — a member of the destination is non-selectable: tapping
          // does nothing and never enters the selection or the commit count.
          if (isSelectMode && isMember) return;
          if (isSelectMode) onToggleSelect?.(item);
          else onPress(item);
        }}
        onLongPress={isSelectMode || !hasMenu ? undefined : () => setMenuVisible(true)}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ selected: isSelectMode ? isSelected : undefined }}
        accessibilityHint={
          isSelectMode && isMember && memberLabel
            ? `${memberLabel}. Not selectable.`
            : isSelectMode && isBulkSelectMode
              ? isSelected
                ? bulkTargetWardrobeName
                  ? `Selected for ${bulkTargetWardrobeName}. Activate to remove.`
                  : 'Selected. Activate to remove.'
                : bulkTargetWardrobeName
                  ? `Activate to add to ${bulkTargetWardrobeName}.`
                  : 'Activate to select for the wardrobe.'
              : isSelectMode
                ? isSelected
                  ? 'Selected for pairing. Activate to remove.'
                  : 'Activate to select for pairing.'
                : hasMenu
                  ? 'Activate to view details. Long press for more actions.'
                  : 'Activate to view details.'
        }>
        <View
          style={{
            aspectRatio: 3 / 4,
            backgroundColor: theme.colors.card,
            borderColor: isSelectMode && isSelected ? theme.colors.accent : theme.colors.border,
            borderRadius: radius.md,
            // Constant 1pt width in both states: toggling to 2pt on selection
            // shrank the content by 2pt on every select/deselect (a visible
            // jitter). Selection is signalled by the accent border colour
            // plus the check badge, never by a width change.
            borderWidth: 1,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {hasBoth && cellWidth > 0 ? (
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              style={{ width: innerWidth, flex: 1 }}>
              <ResilientTileImage
                key={`${item.id}-sketch`}
                thumbnailUrl={withCacheBust(item.sketchImageThumbnailUrl ?? null, item.updatedAt)}
                fullUrl={withCacheBust(item.sketchImageUrl, item.updatedAt)}
                style={{ width: innerWidth, flex: 1 }}
                onExhausted={() => setSketchExhausted(true)}
              />
              <ResilientTileImage
                key={`${item.id}-uploaded`}
                thumbnailUrl={withCacheBust(item.uploadedImageThumbnailUrl ?? null, item.updatedAt)}
                fullUrl={withCacheBust(item.uploadedImageUrl, item.updatedAt)}
                style={{ width: innerWidth, flex: 1 }}
                onExhausted={() => setUploadedExhausted(true)}
              />
            </ScrollView>
          ) : primaryUri ? (
            <ResilientTileImage
              key={`${item.id}-primary`}
              thumbnailUrl={withCacheBust(sketchAvailable ? item.sketchImageThumbnailUrl ?? null : item.uploadedImageThumbnailUrl ?? null, item.updatedAt)}
              fullUrl={withCacheBust(sketchAvailable ? item.sketchImageUrl : item.uploadedImageUrl, item.updatedAt)}
              style={{ height: '100%', width: '100%' }}
              onExhausted={() => (sketchAvailable ? setSketchExhausted(true) : setUploadedExhausted(true))}
            />
          ) : item.sketchStatus === 'pending' ? (
            <VestureOrbit size="small" color={theme.colors.subtleText} />
          ) : (
            <AppIcon color={theme.colors.subtleText} name="shirt" size={22} />
          )}

          {/* No pagination dots on gallery tiles (Project Swiss Package 05 —
              #29): repeated across every two-image tile they added noise to
              the whole gallery. The strip still pages to the original
              photo; Item Detail names which image is shown ("Illustration"
              / "Original reference", Package 04). */}

          {isSelectMode && !isMember ? (
            <View
              style={{
                alignItems: 'center',
                backgroundColor: isSelected ? theme.colors.accent : theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: radius.pill,
                borderWidth: isSelected ? 0 : 1,
                height: 22,
                justifyContent: 'center',
                position: 'absolute',
                right: 6,
                top: 6,
                width: 22,
              }}>
              {isSelected ? <AppIcon color={theme.colors.inverseText} name="check" size={13} /> : null}
            </View>
          ) : null}
        </View>
        <View style={{ gap: 2 }}>
          {/* Capped at 1.5x: an 11pt caption in a ~105pt tile truncates to
              nothing at the largest Dynamic Type sizes, and the tile cannot
              grow to fit it -- the cap keeps the caption readable without
              pretending the layout reflows (02C). */}
          <AppText variant="caption" numberOfLines={2} maxFontSizeMultiplier={1.5}>
            {captionTitle}
          </AppText>
          {brand ? (
            <AppText variant="caption" tone="muted" numberOfLines={1} maxFontSizeMultiplier={1.5}>{brand}</AppText>
          ) : null}
          {isMember && memberLabel ? (
            <AppText variant="caption" tone="muted" numberOfLines={1} maxFontSizeMultiplier={1.5}>{memberLabel}</AppText>
          ) : null}
        </View>
      </PressableScale>
    </View>
    {menuVisible ? (
      <ClosetItemActionsSheet title={item.title} actions={menuActions} onClose={() => setMenuVisible(false)} />
    ) : null}
    </>
  );
});
