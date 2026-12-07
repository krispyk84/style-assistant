import { useMemo } from 'react';
import { View } from 'react-native';

import { ClosetOutfitFavouriteCard } from '@/components/cards/ClosetOutfitFavouriteCard';
import { OutfitResultCard } from '@/components/cards/outfit-result-card';
import type { ImmersiveViewerLook } from '@/components/ui/immersive-outfit-viewer';
import { AppText } from '@/components/ui/app-text';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { SkeletonOutfitCards } from '@/components/ui/skeleton';
import { spacing } from '@/constants/theme';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { buildViewerDetailFromRecommendation } from '@/lib/immersive-viewer-helpers';
import { buildTierHref } from '@/lib/look-route';
import type { LookTierSlug } from '@/types/look-request';
import type { SavedOutfit } from '@/types/style';
import type { WeatherSeason } from '@/types/weather';
import type { useFavouritesData } from './useFavouritesData';

// ── Props ─────────────────────────────────────────────────────────────────────

type TierFilter = 'all' | LookTierSlug;
type SeasonFilter = 'all' | WeatherSeason;

type LooksFavouritesTabProps = {
  data: ReturnType<typeof useFavouritesData>;
  tierFilter: TierFilter;
  seasonFilter: SeasonFilter;
  onAddToWeek: (result: SavedOutfit) => void;
};

// ── View ──────────────────────────────────────────────────────────────────────

export function LooksFavouritesTab({ data, tierFilter, seasonFilter, onAddToWeek }: LooksFavouritesTabProps) {
  const {
    favourites, favouritesLoading, favouritesError, handleDelete,
    closetFavourites, handleDeleteClosetFavourite,
  } = data;
  const viewer = useImmersiveViewer();

  const filtered = favourites.filter((r) => {
    const tierMatch = tierFilter === 'all' || r.recommendation.tier === tierFilter;
    const seasonMatch = seasonFilter === 'all' || r.input.weatherContext?.season === seasonFilter;
    return tierMatch && seasonMatch;
  });

  // One swipeable collection across every favourite currently shown
  // (DESIGN.md's "Immersive Outfit Viewer" section) — no closet-item data
  // at this tab level, so pieces render without an ownership checkmark
  // rather than fabricating one.
  const viewerLooks: ImmersiveViewerLook[] = useMemo(
    () =>
      filtered
        .filter((result) => Boolean(result.recommendation.sketchImageUrl))
        .map((result) => ({
          id: result.id,
          imageUrl: result.recommendation.sketchImageUrl!,
          accessibilityLabel: result.recommendation.title,
          detail: buildViewerDetailFromRecommendation(result.recommendation),
          actions: [{ key: 'remove', label: 'Remove from favourites', icon: 'trash' as const, destructive: true, onPress: () => handleDelete(result.id) }],
          detailHref: buildTierHref(result.recommendation.tier, result.requestId, result.input, result.recommendation),
        })),
    [filtered, handleDelete],
  );

  if (favouritesLoading) return <SkeletonOutfitCards />;
  if (favouritesError) return <ErrorState title="Favourites unavailable" message={favouritesError} />;

  // Closet-generated outfits don't carry a per-outfit season, so only the tier
  // (formality) filter applies to them — a season filter neither includes nor
  // excludes this section.
  const filteredClosetOutfits = closetFavourites.filter(
    (item) => tierFilter === 'all' || item.formality === tierFilter,
  );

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
    <View style={{ gap: spacing.md }}>
      {filtered.map((result) => (
        <OutfitResultCard
          key={result.id}
          result={result}
          onAddToWeek={() => onAddToWeek(result)}
          onDelete={() => handleDelete(result.id)}
          onViewImage={() => {
            const index = viewerLooks.findIndex((look) => look.id === result.id);
            if (index >= 0) viewer.open({ looks: viewerLooks, initialIndex: index });
          }}
        />
      ))}

      {filteredClosetOutfits.length ? (
        <View>
          <AppText variant="sectionTitle" style={{ marginBottom: spacing.xs }}>From your closet</AppText>
          {filteredClosetOutfits.map((item) => (
            <ClosetOutfitFavouriteCard
              key={item.id}
              item={item}
              onDelete={() => handleDeleteClosetFavourite(item.id)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
