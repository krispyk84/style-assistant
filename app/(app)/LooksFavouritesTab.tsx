import { useMemo } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { LooksGalleryGrid, type LooksGalleryTile } from '@/components/cards/looks-gallery-grid';
import { AppText } from '@/components/ui/app-text';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { SkeletonOutfitCards } from '@/components/ui/skeleton';
import { spacing } from '@/constants/theme';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { buildLookRecommendationFromClosetOutfit } from '@/lib/closet-outfit-to-recommendation';
import { applyLooksFilters, formatSeasonLabel, type LooksFilterState } from '@/lib/looks-filters';
import { buildTierHref } from '@/lib/look-route';
import { joinMetadata, lookProvenanceLabel } from '@/lib/look-provenance';
import { buildOutfitHeadline, differentiateOutfitHeadlines, formatTierLabel } from '@/lib/outfit-utils';
import type { SavedOutfit } from '@/types/style';
import type { useFavouritesData } from './useFavouritesData';

// ── Props ─────────────────────────────────────────────────────────────────────

type LooksFavouritesTabProps = {
  data: ReturnType<typeof useFavouritesData>;
  filters: LooksFilterState;
  onAddToWeek: (result: SavedOutfit) => void;
  /** Called before navigating into Outfit Details so LooksScreen preserves the tab + gallery position on return. */
  onNavigateToDetails: () => void;
};

// ── View ──────────────────────────────────────────────────────────────────────

export function LooksFavouritesTab({ data, filters, onAddToWeek, onNavigateToDetails }: LooksFavouritesTabProps) {
  const {
    favourites, favouritesLoading, favouritesError, handleDelete,
    closetFavourites, handleDeleteClosetFavourite,
  } = data;
  const viewer = useImmersiveViewer();

  const filtered = useMemo(
    () =>
      applyLooksFilters(favourites, filters, {
        tier: (result) => result.recommendation.tier,
        season: (result) => result.input.weatherContext?.season ?? null,
        date: (result) => result.savedAt,
      }),
    [favourites, filters],
  );

  // Closet-generated outfits don't carry a per-outfit season, so a season
  // filter neither includes nor excludes this section (the season
  // accessor returns null — see lib/looks-filters.ts).
  const filteredClosetOutfits = useMemo(
    () =>
      applyLooksFilters(closetFavourites, filters, {
        tier: (item) => item.formality,
        season: () => null,
        date: (item) => item.savedAt,
      }),
    [closetFavourites, filters],
  );

  // Tap goes to the canonical Outfit Details (DESIGN.md → Looks) — the
  // Immersive Viewer is NOT the gallery default. Secondary actions live
  // in the tile's contextual menu, not on the tile itself.
  //
  // Package 04: canonical headline with a collision-only qualifier (#13),
  // and the metadata leads with the image's provenance (#57).
  const tiles: LooksGalleryTile[] = useMemo(() => {
    const titles = differentiateOutfitHeadlines(
      filtered.map((result) => ({ key: result.id, headline: buildOutfitHeadline(result.recommendation), recommendation: result.recommendation })),
    );
    return filtered.map((result) => {
        const season = result.input.weatherContext?.season;
        return {
          id: result.id,
          title: titles.get(result.id) ?? buildOutfitHeadline(result.recommendation),
          metadata: joinMetadata([
            lookProvenanceLabel('generated-look'),
            formatTierLabel(result.recommendation.tier),
            season ? formatSeasonLabel(season) : null,
          ]),
          image: { kind: 'remote', uri: result.recommendation.sketchImageUrl ?? null },
          onPress: () => {
            onNavigateToDetails();
            router.push(
              // Package 07 (D04): the favourite's own saved id rides the
              // route, so the detail's actions target exactly this look.
              buildTierHref(result.recommendation.tier, result.requestId, result.input, result.recommendation, {
                source: 'favourite',
                savedOutfitId: result.id,
              }),
            );
          },
          actions: [
            { key: 'add-to-week', label: 'Add to week', icon: 'calendar', onPress: () => onAddToWeek(result) },
            // Project Swiss ER05: un-favouriting is reversible and never
            // touches the underlying garment/closet data — a heart, not a
            // trash can, and no longer styled as destructive.
            { key: 'remove', label: 'Remove from favourites', icon: 'heart', onPress: () => handleDelete(result.id) },
          ],
        };
      });
  }, [filtered, onAddToWeek, handleDelete, onNavigateToDetails]);

  // Closet favourites have no Outfit Details route (the pieces ARE the
  // real closet items already — DESIGN.md → Looks), so tapping a tile
  // opens the Immersive Viewer directly, as before. Their menu offers
  // only "Remove from favourites": no "Add to week", because no
  // closet-plan assignment helper exists yet (the same documented gap
  // the Week section records for moving closet days).
  const closetTiles: LooksGalleryTile[] = useMemo(() => {
    const recommendations = new Map(
      filteredClosetOutfits.map((item) => [item.id, buildLookRecommendationFromClosetOutfit(item.outfit, item.formality)]),
    );
    const titles = differentiateOutfitHeadlines(
      filteredClosetOutfits.map((item) => {
        const recommendation = recommendations.get(item.id)!;
        return { key: item.id, headline: buildOutfitHeadline(recommendation), recommendation };
      }),
    );
    return filteredClosetOutfits.map((item) => {
        const editorialTitle = titles.get(item.id) ?? buildOutfitHeadline(recommendations.get(item.id)!);
        // Project Swiss ER05: the tile's own metadata drops the provenance
        // segment — it sits directly under this section's "From your
        // closet" heading, so repeating it per tile was redundant copy.
        // The Immersive Viewer's own detail subtitle (viewerSubtitle,
        // below) keeps it, since that section header isn't visible once
        // the viewer is open full-screen.
        const metadata = joinMetadata([formatTierLabel(item.formality)]);
        const viewerSubtitle = joinMetadata([lookProvenanceLabel('closet-look'), formatTierLabel(item.formality)]);
        return {
          id: item.id,
          title: editorialTitle,
          metadata,
          image: { kind: 'generated', uri: item.outfit.sketchImageUrl, status: item.outfit.sketchStatus },
          onPress: () => {
            if (!item.outfit.sketchImageUrl) return;
            viewer.open({
              looks: [
                {
                  id: item.outfit.id,
                  imageUrl: item.outfit.sketchImageUrl,
                  accessibilityLabel: editorialTitle,
                  detail: {
                    title: editorialTitle,
                    subtitle: viewerSubtitle,
                    whyItWorks: item.outfit.whyItWorks,
                  },
                },
              ],
            });
          },
          actions: [
            // Project Swiss ER05: heart, not trash — same reasoning as the generated-look tiles above.
            { key: 'remove', label: 'Remove from favourites', icon: 'heart', onPress: () => handleDeleteClosetFavourite(item.id) },
          ],
        };
      });
  }, [filteredClosetOutfits, handleDeleteClosetFavourite, viewer]);

  if (favouritesLoading) return <SkeletonOutfitCards />;
  if (favouritesError) return <ErrorState title="Favourites unavailable" message={favouritesError} />;

  if (!filtered.length && !filteredClosetOutfits.length) {
    if (favourites.length || closetFavourites.length) {
      return (
        <EmptyState
          title="No matches"
          message="No saved outfits match the selected filters."
        />
      );
    }

    return (
      <EmptyState
        title="No saved outfits"
        message="Save a recommendation from the result page and it will appear here."
        actionLabel="Create a look"
        actionHref="/create-look"
      />
    );
  }

  return (
    <View style={{ gap: spacing.xl }}>
      {filtered.length ? <LooksGalleryGrid tiles={tiles} /> : null}

      {filteredClosetOutfits.length ? (
        <View style={{ gap: spacing.md }}>
          <AppText variant="itemTitle">From your closet</AppText>
          <LooksGalleryGrid tiles={closetTiles} />
        </View>
      ) : null}
    </View>
  );
}
