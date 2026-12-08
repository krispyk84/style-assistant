import { useState } from 'react';
import { View } from 'react-native';

import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { RemoteImagePanel, SKETCH_ASPECT_RATIO } from '@/components/ui/remote-image-panel';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { chunkLooksIntoRows, LOOKS_GALLERY_COLUMNS } from '@/lib/looks-gallery';
import { LooksGalleryItemMenu, type LooksGalleryAction } from './looks-gallery-item-menu';

// ── Looks gallery — the Editorial Collection (WP2) ───────────────────────────
//
// A two-column editorial outfit gallery as the default browsing experience
// (DESIGN.md → Looks). Explicit paired rows — two `flex: 1` cells sharing a
// row with a `gap` between them — reusing the proven Phase 02 Closet pilot
// grid construction, never a single `flexWrap` container of
// percentage-width tiles (that construction silently overflows: the D20
// class of bug). An odd final row gets an invisible `flex: 1` spacer so
// its tile keeps an ordinary grid position.
//
// Tiles carry minimal visual containers — no card surface, no border, no
// enclosing radius around the tile. The illustration is a consistent
// portrait canvas with the complete outfit visible (`contain`, never
// cover-cropped); the concise editorial title sits beneath it with one
// restrained metadata line. Titles are deterministic
// (`buildEditorialOutfitTitle` / `shortenGarmentDisplayName` — built by
// the caller, never an AI call here).
//
// Tap goes to the caller's `onPress` — for AI outfits that is the
// canonical Outfit Details route, never the Immersive Viewer as the
// default (the viewer is a deliberate image-inspection interaction from
// within Details). Closet favourites have no detail route, so their
// `onPress` opens the viewer directly (a documented gap, DESIGN.md →
// Looks). Long-press anywhere on a tile, or the tile's small ellipsis,
// opens the contextual action sheet — delete and "Add to week" live
// there, never as prominent controls on the tile itself.
//
// The two image kinds exist because the two origins store sketches
// differently: AI outfits keep a remote sketch URL (`RemoteImagePanel`,
// 2:3 portrait), closet outfits keep a local generated sketch
// (`GeneratedSketchPanel`, 3:4 — its native ratio, kept rather than
// letterboxed into 2:3). Each section's rows are uniform because a grid
// never mixes kinds within one section.

export type LooksGalleryTileImage =
  | { kind: 'remote'; uri: string | null }
  | { kind: 'generated'; uri: string | null; status: 'pending' | 'ready' | 'failed' };

export type LooksGalleryTile = {
  id: string;
  title: string;
  /** One restrained line, e.g. "Smart casual · Winter" or "Smart casual · from your closet". */
  metadata: string;
  image: LooksGalleryTileImage;
  /** Tap destination — canonical Outfit Details for AI outfits, the Immersive Viewer for closet favourites. */
  onPress: () => void;
  /** Contextual actions for the tile's menu (long-press / ellipsis). */
  actions: LooksGalleryAction[];
};

type LooksGalleryGridProps = {
  tiles: LooksGalleryTile[];
};

export function LooksGalleryGrid({ tiles }: LooksGalleryGridProps) {
  const [menuTile, setMenuTile] = useState<LooksGalleryTile | null>(null);
  const rows = chunkLooksIntoRows(tiles);

  return (
    <View style={{ gap: spacing.sm }}>
      {rows.map((row) => (
        <View key={row[0]?.id ?? 'empty'} style={{ flexDirection: 'row', gap: spacing.sm }}>
          {row.map((tile) => (
            <LooksGalleryTileView key={tile.id} tile={tile} onOpenMenu={() => setMenuTile(tile)} />
          ))}
          {row.length < LOOKS_GALLERY_COLUMNS
            ? Array.from({ length: LOOKS_GALLERY_COLUMNS - row.length }).map((_, i) => (
                <View key={`empty-${i}`} style={{ flex: 1 }} />
              ))
            : null}
        </View>
      ))}
      {menuTile ? (
        <LooksGalleryItemMenu
          title={menuTile.title}
          actions={menuTile.actions}
          onClose={() => setMenuTile(null)}
        />
      ) : null}
    </View>
  );
}

// ── Tile ─────────────────────────────────────────────────────────────────────

type LooksGalleryTileViewProps = {
  tile: LooksGalleryTile;
  onOpenMenu: () => void;
};

function LooksGalleryTileView({ tile, onOpenMenu }: LooksGalleryTileViewProps) {
  const { theme } = useTheme();

  return (
    <View style={{ flex: 1 }}>
      <PressableScale
        style={{ flex: 1, gap: spacing.xs }}
        onPress={tile.onPress}
        onLongPress={onOpenMenu}
        accessibilityRole="button"
        accessibilityLabel={`${tile.title}. ${tile.metadata}`}
        accessibilityHint="Activate to view details. Long press for more actions.">
        {tile.image.kind === 'remote' ? (
          <RemoteImagePanel
            uri={tile.image.uri}
            aspectRatio={SKETCH_ASPECT_RATIO}
            minHeight={240}
            resizeMode="contain"
            borderRadius={radius.md}
            fallbackTitle="Sketch unavailable"
            fallbackMessage="The saved illustration could not be displayed."
            imageAccessibilityLabel={tile.title}
          />
        ) : (
          <View
            style={{
              aspectRatio: 3 / 4,
              backgroundColor: theme.colors.subtleSurface,
              borderRadius: radius.md,
              overflow: 'hidden',
            }}>
            <GeneratedSketchPanel
              mode="compact"
              status={tile.image.status}
              imageUrl={tile.image.uri}
              aspectRatio={3 / 4}
              resizeMode="contain"
              imageAccessibilityLabel={tile.title}
            />
          </View>
        )}
        <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: spacing.xs }}>
          <View style={{ flex: 1, gap: 2 }}>
            {/* Capped at 1.5x: a 17pt title in a ~170pt tile truncates to
                nothing at the largest Dynamic Type sizes, and the tile
                cannot grow to fit it — the cap keeps the title readable
                without pretending the layout reflows (02C, same as the
                Closet grid's caption cap). */}
            <AppText variant="itemTitle" numberOfLines={2} maxFontSizeMultiplier={1.5}>
              {tile.title}
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={2} maxFontSizeMultiplier={1.5}>
              {tile.metadata}
            </AppText>
          </View>
          <PressableScale
            onPress={(e) => {
              e.stopPropagation();
              onOpenMenu();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Actions for ${tile.title}`}
            hitSlop={8}
            style={{ alignItems: 'center', height: 28, justifyContent: 'center', width: 28 }}>
            <AppIcon name="more-horizontal" size={18} color={theme.colors.mutedText} />
          </PressableScale>
        </View>
      </PressableScale>
    </View>
  );
}
