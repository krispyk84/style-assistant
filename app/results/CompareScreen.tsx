import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { anchorClosetItemIdFrom, buildLabeledPieces } from '@/components/cards/look-result-card-helpers';
import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { PiecesGrid } from '@/components/outfit-anatomy/PiecesGrid';
import { StylistsNote } from '@/components/outfit-anatomy/StylistsNote';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PrimaryButton } from '@/components/ui/primary-button';
import { ScreenHeader } from '@/components/ui/screen-header';
import { WeekPickerModal } from '@/components/week/week-picker-modal';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import type { ImmersiveViewerLook } from '@/components/ui/immersive-outfit-viewer';
import { buildViewerDetailFromRecommendation } from '@/lib/immersive-viewer-helpers';
import { buildSavedOutfitId } from '@/lib/saved-outfits-storage';
import { findBestClosetMatch } from '@/lib/closet-match';
import { buildEditorialOutfitTitle, formatTierLabel } from '@/lib/outfit-utils';
import { useToast } from '@/components/ui/toast-provider';
import { normalizePiece, LOOK_TIER_OPTIONS, type LookTierSlug } from '@/types/look-request';
import type { ClosetItem } from '@/types/closet';
import { performAssignToWeek, performSaveOutfit } from './result-actions';
import { useCompareData, type CompareLookData } from './useCompareData';

// ── Side-by-Side Comparison (CP06, Phase 06) ────────────────────────────────
//
// One screen holding exactly two alternatives of one tier, entered only
// from MultiLookResults' Compare mode (see DESIGN.md's "Side-by-Side
// Comparison" for the full definition). The illustrations sit side by side
// at the top — the comparison itself — and each look's full Anatomy
// breakdown (title, metadata, PiecesGrid, StylistsNote) follows below it,
// with the same Save to Looks / Add to week actions the results screen
// offers. Love/hate and second opinion are out of v1: they live on the
// results screen, and this screen is for choosing between two looks, not
// for giving feedback on one.
//
// Viewer contract (DESIGN.md "Bidirectional navigation"): this screen
// renders both looks' full details inline below, so each illustration
// opens the viewer with `openedFromLookIds` for both looks — "Outfit
// details" from the viewer dismisses back onto this screen, never pushing
// a duplicate.
//
// Save identity: tierGeneration is 0 here, matching MultiLookResults —
// that flow never regenerates a successful look, so 0 is the only
// generation a compared look can have. The compare route is only ever
// pushed from there; a deep link with any other ids still loads, but its
// Save state is read against generation 0.

export function CompareScreen() {
  const params = useLocalSearchParams<{ a?: string; b?: string; tier?: string }>();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const viewer = useImmersiveViewer();

  const tier = useMemo<LookTierSlug | null>(() => {
    const candidate = params.tier as LookTierSlug | undefined;
    return candidate && (LOOK_TIER_OPTIONS as readonly string[]).includes(candidate) ? candidate : null;
  }, [params.tier]);
  const requestIdA = params.a ?? '';
  const requestIdB = params.b ?? '';
  const validParams = Boolean(tier && requestIdA && requestIdB && requestIdA !== requestIdB);

  const { looks, isLoading, errorFailure, closetItems, savedOutfitIds, setSavedOutfitIds, reload } =
    // Invalid params fetch nothing — the hook skips on empty ids, and the
    // screen below renders the not-found state instead.
    useCompareData(validParams ? requestIdA : '', validParams ? requestIdB : '');

  const [savingRequestId, setSavingRequestId] = useState<string | null>(null);
  const [weekPickerRequestId, setWeekPickerRequestId] = useState<string | null>(null);

  // Per-look closet-match maps — the same derivation MultiLookResults
  // runs for its own cards, so ownership captions agree between the two
  // screens (a piece matched there is matched here).
  const matchMaps = useMemo(() => {
    const result: Record<string, Record<string, ClosetItem | null>> = {};
    if (!looks || !tier) return result;
    for (const look of looks) {
      const recommendation = look.response.recommendations.find((r) => r.tier === tier);
      if (!recommendation || !closetItems.length) {
        result[look.requestId] = {};
        continue;
      }
      const pieces = [
        ...recommendation.keyPieces,
        ...recommendation.shoes,
        ...recommendation.accessories,
      ].map((p) => normalizePiece(p));
      const map: Record<string, ClosetItem | null> = {};
      for (const piece of pieces) {
        map[piece.display_name] = findBestClosetMatch(piece, closetItems, undefined);
      }
      result[look.requestId] = map;
    }
    return result;
  }, [looks, closetItems, tier]);

  function recommendationFor(look: CompareLookData) {
    return tier ? look.response.recommendations.find((r) => r.tier === tier) ?? null : null;
  }

  function anchorInfoFor(look: CompareLookData) {
    const uploaded = look.response.input.uploadedAnchorImage ?? null;
    return {
      description: look.response.input.anchorItemDescription,
      closetItemId: anchorClosetItemIdFrom(uploaded),
      imageUrl: uploaded?.publicUrl ?? look.response.input.anchorImage?.uri ?? null,
    };
  }

  async function handleSave(look: CompareLookData) {
    if (!tier) return;
    const recommendation = recommendationFor(look);
    if (!recommendation) return;
    await performSaveOutfit({
      requestId: look.requestId,
      tier,
      tierGeneration: 0,
      input: look.response.input,
      recommendation,
      savedOutfitIds,
      setSaving: (isSaving) => setSavingRequestId(isSaving ? look.requestId : null),
      onSaved: (savedOutfitId) => setSavedOutfitIds((prev) => [...prev, savedOutfitId]),
      showToast,
    });
  }

  async function handleAssignToWeek(dayKey: string, dayLabel: string) {
    if (!tier || !weekPickerRequestId || !looks) return;
    const look = looks.find((l) => l.requestId === weekPickerRequestId);
    const recommendation = look ? recommendationFor(look) : null;
    if (!look || !recommendation) return;
    await performAssignToWeek({
      dayKey,
      dayLabel,
      requestId: look.requestId,
      tier,
      input: look.response.input,
      recommendation,
      showToast,
    });
    setWeekPickerRequestId(null);
  }

  // Both ready looks as one swipeable viewer collection. The screen renders
  // both breakdowns inline, so openedFromLookIds covers both (see header
  // comment). Viewer actions are the screen's own Save / Add to week —
  // no second opinion in v1.
  const viewerLooks: ImmersiveViewerLook[] = useMemo(() => {
    if (!looks || !tier) return [];
    return looks
      .map((look) => ({ look, recommendation: recommendationFor(look) }))
      .filter(
        (entry): entry is { look: CompareLookData; recommendation: NonNullable<ReturnType<typeof recommendationFor>> } =>
          Boolean(entry.recommendation?.sketchStatus === 'ready' && entry.recommendation.sketchImageUrl),
      )
      .map(({ look, recommendation }) => {
        const savedId = buildSavedOutfitId(look.requestId, tier, 0);
        return {
          id: look.requestId,
          imageUrl: recommendation.sketchImageUrl!,
          accessibilityLabel: recommendation.title,
          detail: buildViewerDetailFromRecommendation(recommendation),
          actions: [
            {
              key: 'save',
              label: savedOutfitIds.includes(savedId) ? 'Saved' : 'Save outfit',
              icon: 'bookmark' as const,
              onPress: () => void handleSave(look),
            },
            { key: 'add-to-week', label: 'Add to week', icon: 'calendar' as const, onPress: () => setWeekPickerRequestId(look.requestId) },
          ],
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looks, tier, savedOutfitIds]);

  function openViewer(index: number) {
    if (!looks) return;
    const readyIndex = viewerLooks.findIndex((entry) => entry.id === looks[index]!.requestId);
    if (readyIndex >= 0) {
      viewer.open({
        looks: viewerLooks,
        initialIndex: readyIndex,
        openedFromLookIds: viewerLooks.map((entry) => entry.id),
      });
    }
  }

  if (!validParams) {
    return (
      <AppScreen>
        <ErrorState
          title="Result not found"
          message="Compare needs two looks from the same results screen."
          actionLabel="Go to history"
          actionHref="/(app)/history"
        />
      </AppScreen>
    );
  }

  if (isLoading) {
    return (
      <AppScreen>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <LoadingState label="Loading the two looks." />
        </View>
      </AppScreen>
    );
  }

  if (!looks || errorFailure) {
    return (
      <AppScreen>
        <ErrorState
          title={errorFailure?.title ?? 'Result not found'}
          message={errorFailure?.message ?? 'The app could not load the looks to compare.'}
          actionLabel={errorFailure?.needsApiKey ? 'Open Settings' : 'Go to history'}
          actionHref={errorFailure?.needsApiKey ? '/settings' : '/(app)/history'}
          onRetry={reload}
        />
      </AppScreen>
    );
  }

  const missingTier = looks.some((look) => !recommendationFor(look));
  if (missingTier) {
    return (
      <AppScreen>
        <ErrorState
          title="Result not found"
          message="One of the two looks has no recommendation for this tier."
          actionLabel="Go to history"
          actionHref="/(app)/history"
        />
      </AppScreen>
    );
  }

  return (
    <AppScreen scrollable avoidsKeyboard={false}>
      <View style={{ gap: spacing.xl, paddingBottom: spacing.xl }}>
        {/* Minimal back-only header — lead with the result (DESIGN.md's
            "Lead with the result" rule). The pair below is the result. */}
        <ScreenHeader showBack />
        <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>Compare</AppText>

        {/* Illustration pair — the comparison itself. Each side opens the
            viewer with both looks (openedFromLookIds), so swiping between
            them and dismissing back here is one gesture each. */}
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {looks.map((look, index) => {
            const recommendation = recommendationFor(look)!;
            const ready = recommendation.sketchStatus === 'ready' && Boolean(recommendation.sketchImageUrl);
            return (
              <View key={look.requestId} style={{ flex: 1, gap: spacing.xs }}>
                <GeneratedSketchPanel
                  mode="compact"
                  status={recommendation.sketchStatus}
                  imageUrl={recommendation.sketchImageUrl}
                  aspectRatio={3 / 4}
                  resizeMode="contain"
                  borderRadius={radius.md}
                  failedDetail={recommendation.sketchErrorMessage}
                  onPressImage={ready ? () => openViewer(index) : undefined}
                  imageAccessibilityLabel={recommendation.title}
                />
                <AppText variant="caption" tone="muted" style={{ textAlign: 'center' }}>
                  Look {index + 1}
                </AppText>
              </View>
            );
          })}
        </View>

        {/* Per-look breakdowns — the same Anatomy hierarchy as a result
            card (title, metadata, actions, pieces, note), minus the
            illustration already shown above. */}
        {looks.map((look, index) => {
          const recommendation = recommendationFor(look)!;
          const editorialTitle = buildEditorialOutfitTitle(recommendation);
          const anchorInfo = anchorInfoFor(look);
          const labeledPieces = buildLabeledPieces(
            recommendation,
            closetItems,
            matchMaps[look.requestId],
            anchorInfo.description,
            anchorInfo.closetItemId,
          );
          const savedId = buildSavedOutfitId(look.requestId, tier!, 0);
          const isSaved = savedOutfitIds.includes(savedId);
          const isSaving = savingRequestId === look.requestId;
          return (
            <View key={look.requestId} style={{ gap: spacing.md }}>
              <View style={{ gap: 2 }}>
                <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
                  Look {index + 1}
                </AppText>
                <AppText variant="sectionHeading">{editorialTitle}</AppText>
                <AppText variant="metadata" tone="muted">{formatTierLabel(recommendation.tier)}</AppText>
              </View>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <PrimaryButton
                  variant="secondary"
                  size="compact"
                  icon="bookmark"
                  label={isSaved ? 'Saved' : isSaving ? 'Saving' : 'Save'}
                  disabled={isSaved || isSaving}
                  loading={isSaving}
                  onPress={() => void handleSave(look)}
                  containerStyle={{ flex: 1 }}
                />
                <PrimaryButton
                  variant="secondary"
                  size="compact"
                  icon="calendar"
                  label="Add to week"
                  onPress={() => setWeekPickerRequestId(look.requestId)}
                  containerStyle={{ flex: 1 }}
                />
              </View>
              <PiecesGrid
                pieces={labeledPieces}
                anchorImageUrl={anchorInfo.imageUrl}
                isDirectWardrobeReference={!!recommendation.closetItemIds?.length}
              />
              <StylistsNote
                whyItWorks={recommendation.whyItWorks}
                stylingDirection={recommendation.stylingDirection}
                fitNotes={recommendation.fitNotes}
              />
            </View>
          );
        })}
      </View>

      <WeekPickerModal
        visible={Boolean(weekPickerRequestId)}
        onClose={() => setWeekPickerRequestId(null)}
        onSelectDay={handleAssignToWeek}
      />
    </AppScreen>
  );
}
