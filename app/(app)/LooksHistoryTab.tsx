import { useMemo } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';

import { LooksGalleryGrid, type LooksGalleryTile } from '@/components/cards/looks-gallery-grid';
import { AppText } from '@/components/ui/app-text';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { SkeletonOutfitCards } from '@/components/ui/skeleton';
import { spacing } from '@/constants/theme';
import { applyLooksFilters, formatSeasonLabel, type LooksFilterState } from '@/lib/looks-filters';
import { buildTierHref } from '@/lib/look-route';
import { buildDeleteHistoryConfirmation } from '@/lib/look-detail-actions';
import { buildVariationLabels } from '@/lib/generation-session';
import { joinMetadata } from '@/lib/look-provenance';
import { buildOutfitHeadline, differentiateOutfitHeadlines, formatTierLabel } from '@/lib/outfit-utils';
import type { SavedOutfit } from '@/types/style';
import type { useHistoryData } from './useHistoryData';

const HISTORY_RETENTION_LIMIT = 50;

function RetentionNotice() {
  return (
    <AppText variant="metadata" tone="muted" style={{ paddingBottom: spacing.sm }}>
      Only your {HISTORY_RETENTION_LIMIT} most recent generated looks are kept — older ones are
      automatically removed. Anything saved to Favourites or your Week planner is kept regardless.
    </AppText>
  );
}

// ── Props ─────────────────────────────────────────────────────────────────────

type LooksHistoryTabProps = {
  data: ReturnType<typeof useHistoryData>;
  filters: LooksFilterState;
  onAddToWeek: (result: SavedOutfit) => void;
  /** Called before navigating into Outfit Details so LooksScreen preserves the tab + gallery position on return. */
  onNavigateToDetails: () => void;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return 'recently';
  }
}

// ── View ──────────────────────────────────────────────────────────────────────

export function LooksHistoryTab({ data, filters, onAddToWeek, onNavigateToDetails }: LooksHistoryTabProps) {
  const {
    historyCards,
    historyLoading,
    historyError,
    historyLoadingMore,
    historyHasMore,
    deletingHistoryRequestId,
    handleDelete,
  } = data;

  const filtered = useMemo(
    () =>
      applyLooksFilters(historyCards, filters, {
        tier: (card) => card.recommendation.tier,
        season: (card) => card.input.weatherContext?.season ?? null,
        date: (card) => card.createdAt,
      }),
    [historyCards, filters],
  );

  // Tap goes to the canonical Outfit Details (DESIGN.md → Looks) — the
  // Immersive Viewer is NOT the gallery default. Secondary actions live
  // in the tile's contextual menu, not on the tile itself. Deleting a
  // history look removes all tier cards of its request (the pre-WP2
  // behaviour) — the menu labels it "Delete from history" so it is never
  // confused with removing a favourite.
  //
  // Package 04: titles go through the canonical headline builder, with a
  // qualifier only where two loaded cards would otherwise collide (#13,
  // #59); same-tier variations of one brief are related by their real
  // request ids ("Variation 2"), never by title similarity (#59); and the
  // metadata leads with the image's provenance (#57).
  const tiles: LooksGalleryTile[] = useMemo(() => {
    const titles = differentiateOutfitHeadlines(
      filtered.map((card) => ({ key: card.id, headline: buildOutfitHeadline(card.recommendation), recommendation: card.recommendation })),
    );
    const variationLabels = buildVariationLabels(historyCards);
    // Follow-up B: "Delete from history" is gated by a native confirmation
    // that names its scope (every tier of the request). The menu keeps its
    // deferred-action pattern — this runs from the sheet's onDismissed, so the
    // Alert is never presented over a sheet that is still leaving. Cancel
    // leaves everything untouched; the delete itself is unchanged.
    function confirmDelete(requestId: string, lookTitle: string) {
      const versionCount = historyCards.filter((c) => c.requestId === requestId).length;
      const copy = buildDeleteHistoryConfirmation(lookTitle, versionCount);
      Alert.alert(copy.title, copy.message, [
        { text: copy.cancelLabel, style: 'cancel' },
        { text: copy.confirmLabel, style: 'destructive', onPress: () => void handleDelete(requestId) },
      ]);
    }
    return filtered.map((card) => {
        const result: SavedOutfit = {
          id: card.id,
          requestId: card.requestId,
          savedAt: card.createdAt,
          input: card.input as SavedOutfit['input'],
          recommendation: card.recommendation,
        };
        const season = card.input.weatherContext?.season;
        // Project Swiss ER05: no per-tile provenance label — the whole
        // History tab is already scoped to one provenance (generated
        // looks), so repeating it on every tile was pure redundant copy.
        const metadata = joinMetadata([
          formatTierLabel(card.recommendation.tier),
          variationLabels.get(card.id),
          season ? formatSeasonLabel(season) : null,
          `Created ${formatDate(card.createdAt)}`,
        ]);
        const title = titles.get(card.id) ?? buildOutfitHeadline(card.recommendation);
        return {
          id: card.id,
          title,
          metadata,
          image: { kind: 'remote', uri: card.recommendation.sketchImageUrl ?? null },
          onPress: () => {
            onNavigateToDetails();
            router.push(
              buildTierHref(
                card.recommendation.tier,
                card.requestId,
                card.input as SavedOutfit['input'],
                card.recommendation,
                { source: 'history' },
              ),
            );
          },
          actions: [
            { key: 'add-to-week', label: 'Add to week', icon: 'calendar', onPress: () => onAddToWeek(result) },
            // While this request is being deleted there is no delete
            // action to offer (pre-WP2: the card rendered no delete
            // button in that state).
            ...(deletingHistoryRequestId === card.requestId
              ? []
              : [
                  {
                    key: 'delete',
                    label: 'Delete from history',
                    icon: 'trash' as const,
                    destructive: true,
                    onPress: () => confirmDelete(card.requestId, title),
                  },
                ]),
          ],
        };
      });
  }, [filtered, historyCards, onAddToWeek, handleDelete, deletingHistoryRequestId, onNavigateToDetails]);

  if (historyLoading) return <SkeletonOutfitCards />;
  if (historyError) return <ErrorState title="History unavailable" message={historyError} />;

  if (!filtered.length) {
    return (
      <>
        <RetentionNotice />
        {historyCards.length ? (
          <EmptyState title="No matches" message="No generated looks match the selected filters." />
        ) : (
          <EmptyState
            title="No generated looks"
            message="Every look you generate will appear here. Create your first look to get started."
            actionLabel="Create a look"
            actionHref="/create-look"
          />
        )}
      </>
    );
  }

  return (
    <>
      <RetentionNotice />
      <LooksGalleryGrid tiles={tiles} />

      {/* Pagination indicator */}
      {historyLoadingMore ? (
        <LoadingState label="Loading more." />
      ) : !historyHasMore ? (
        <AppText
          variant="metadata"
          tone="muted"
          style={{ paddingVertical: spacing.sm, textAlign: 'center' }}>
          All looks loaded
        </AppText>
      ) : null}
    </>
  );
}
