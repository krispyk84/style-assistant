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
import { sketchImageUrlForTile, uploadedImageUrlForTile, withCacheBust } from '@/lib/closet-item-images';
import { COLUMN_COUNT, pageIndexForOffset, type ClosetRow } from '@/app/(app)/closet-grid-utils';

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

export const ClosetGridRow = React.memo(function ClosetGridRow({ row, cellWidth, columnCount = COLUMN_COUNT, onPressItem, onEditItem, onPairItem, isSelectMode, selectedItemIds, onToggleSelect, memberItemIds, memberLabel, isBulkSelectMode, bulkTargetWardrobeName }: ClosetGridRowProps) {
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

const ClosetGridItem = React.memo(function ClosetGridItem({ item, cellWidth, onPress, onEditItem, onPairItem, isSelectMode, isSelected, onToggleSelect, isMember, memberLabel, isBulkSelectMode, bulkTargetWardrobeName }: ClosetGridItemProps) {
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
  const accessibilityLabel = isMember && memberLabel
    ? item.brand
      ? `${item.title}, ${item.brand}, ${memberLabel}`
      : `${item.title}, ${memberLabel}`
    : item.brand
      ? `${item.title}, ${item.brand}`
      : item.title;
  // Which of the two pages (sketch / uploaded photo) the strip has settled
  // on — the dots below read this, so they indicate the visible page
  // instead of sitting static (WP3: the old dots never moved).
  const [activePage, setActivePage] = useState(0);
  // Long-press menu (CP04) — same per-tile pattern as WeekDayCard's
  // ellipsis menu: the tile owns its own open state and mounts the sheet
  // only while open. No long-press in pair-select mode: there the tile's
  // job is selection, and the pairing bar is the affordance.
  const [menuVisible, setMenuVisible] = useState(false);
  const menuActions: ClosetItemAction[] = [
    { key: 'view', label: 'View details', icon: 'eye', onPress: () => onPress(item) },
    ...(onEditItem ? [{ key: 'edit', label: 'Edit', icon: 'pencil' as const, onPress: () => onEditItem(item) }] : []),
    ...(onPairItem ? [{ key: 'pair', label: 'Pair with another item', icon: 'add-circle' as const, onPress: () => onPairItem(item) }] : []),
  ];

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
        onLongPress={isSelectMode ? undefined : () => setMenuVisible(true)}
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
                : 'Activate to view details. Long press for more actions.'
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
              onMomentumScrollEnd={(e) => setActivePage(pageIndexForOffset(e.nativeEvent.contentOffset.x, innerWidth))}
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

          {hasBoth && !isSelectMode ? (
            <View style={{ bottom: 6, flexDirection: 'row', gap: 4, position: 'absolute', alignSelf: 'center' }}>
              {/* Dark dots, not white: sketches sit on a near-white studio
                  backdrop, so white dots were invisible. They can still be
                  low-contrast over a dark uploaded photo -- a legibility
                  scrim is a future call, recorded in PILOT_NOTES.md.
                  The dots follow the settled page (onMomentumScrollEnd
                  above): the leading dot is the sketch, the second the
                  uploaded photo. */}
              <View style={{ backgroundColor: theme.colors.text, borderRadius: radius.pill, height: 5, width: 5, opacity: activePage === 0 ? 0.9 : 0.45 }} />
              <View style={{ backgroundColor: theme.colors.text, borderRadius: radius.pill, height: 5, width: 5, opacity: activePage === 1 ? 0.9 : 0.45 }} />
            </View>
          ) : null}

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
            {item.title}
          </AppText>
          {item.brand ? (
            <AppText variant="caption" tone="muted" numberOfLines={1} maxFontSizeMultiplier={1.5}>{item.brand}</AppText>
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
