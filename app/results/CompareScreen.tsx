import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { anchorClosetItemIdFrom, buildLabeledPieces } from '@/components/cards/look-result-card-helpers';
import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { PiecesGrid } from '@/components/outfit-anatomy/PiecesGrid';
import { StylistsNote } from '@/components/outfit-anatomy/StylistsNote';
import { AppIcon } from '@/components/ui/app-icon';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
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
import { buildCompareDiff } from '@/lib/compare-diff';
import { buildOutfitHeadline, formatTierLabel } from '@/lib/outfit-utils';
import { useToast } from '@/components/ui/toast-provider';
import { useMatchSensitivity } from '@/hooks/use-match-sensitivity';
import { normalizePiece, LOOK_TIER_OPTIONS, type LookTierSlug } from '@/types/look-request';
import type { ClosetItem } from '@/types/closet';
import { performAssignToWeek, performSaveOutfit, SAVED_TO_FAVOURITES_MESSAGE } from './result-actions';
import { useCompareData, type CompareLookData } from './useCompareData';

// ── Side-by-Side Comparison (CP06, Phase 06; CP06b diff view) ───────────────
//
// One screen holding exactly two alternatives of one tier, entered only
// from MultiLookResults' Compare mode (see DESIGN.md's "Side-by-Side
// Comparison" for the full definition). The illustrations sit side by side
// at the top — the comparison itself — and the DEFAULT view below them is
// a deterministic diff (CP06b): "What changes" / "What stays", pieces side
// by side by garment role, computed from the two looks' piece data, never
// AI-generated — plus both stylists' notes. Each look's full Anatomy
// breakdown (title, metadata, Save to Looks / Add to week, PiecesGrid,
// StylistsNote) is available on demand behind a disclosure per look
// (accordion: one open at a time), not rendered by default. The note
// repeats by design: the notes section compares the two rationales, while
// the expanded section is one look's complete detail to act on.
// Love/hate and second opinion are out of v1: they live on the results
// screen, and this screen is for choosing between two looks, not for
// giving feedback on one.
//
// Viewer contract (DESIGN.md "Bidirectional navigation"): this screen IS
// the details destination for both looks — the full breakdowns live here
// behind disclosure — so each illustration opens the viewer with
// `openedFromLookIds` for both looks, and "Outfit details" from the
// viewer dismisses back onto this screen, never pushing a duplicate.
//
// Save identity: tierGeneration is 0 here, matching MultiLookResults —
// that flow never regenerates a successful look, so 0 is the only
// generation a compared look can have. The compare route is only ever
// pushed from there; a deep link with any other ids still loads, but its
// Save state is read against generation 0.

function DiffValue({ value }: { value: string | null }) {
  if (value === null) {
    return (
      <AppText variant="secondaryBody" tone="muted" style={{ flex: 1 }}>
        Not in this look
      </AppText>
    );
  }
  return (
    <AppText variant="secondaryBody" style={{ flex: 1 }}>
      {value}
    </AppText>
  );
}

export function CompareScreen() {
  const params = useLocalSearchParams<{ a?: string; b?: string; tier?: string }>();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const viewer = useImmersiveViewer();
  const sensitivity = useMatchSensitivity();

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
  // One look's full Anatomy open at a time — the diff above is the
  // comparison; the disclosure is for acting on one look.
  const [expandedRequestId, setExpandedRequestId] = useState<string | null>(null);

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
        map[piece.display_name] = findBestClosetMatch(piece, closetItems, undefined, sensitivity);
      }
      result[look.requestId] = map;
    }
    return result;
  }, [looks, closetItems, tier, sensitivity]);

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

  // Per-look Anatomy inputs, computed once — the diff and the disclosures
  // both read from here, so the piece lists never diverge.
  const lookSections = useMemo(() => {
    if (!looks || !tier) return null;
    return looks.map((look) => {
      const recommendation = recommendationFor(look)!;
      const anchorInfo = anchorInfoFor(look);
      return {
        look,
        recommendation,
        editorialTitle: buildOutfitHeadline(recommendation),
        anchorInfo,
        labeledPieces: buildLabeledPieces(
          recommendation,
          closetItems,
          matchMaps[look.requestId],
          anchorInfo.description,
          anchorInfo.closetItemId,
          sensitivity,
        ),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looks, tier, closetItems, matchMaps, sensitivity]);

  const diff = useMemo(() => {
    if (!lookSections || lookSections.length < 2) return null;
    return buildCompareDiff(lookSections[0]!.labeledPieces, lookSections[1]!.labeledPieces);
  }, [lookSections]);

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
      savedMessage: SAVED_TO_FAVOURITES_MESSAGE,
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

  // Both ready looks as one swipeable viewer collection. The screen is the
  // details destination for both looks (full breakdowns behind disclosure),
  // so openedFromLookIds covers both (see header comment). Viewer actions
  // are the screen's own Save / Add to week — no second opinion in v1.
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
  if (missingTier || !lookSections || !diff) {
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

        {/* The diff — the default view (CP06b). Deterministic, from the two
            looks' piece data; no AI call. "What changes" pairs the two
            values side by side by garment role; "What stays" shows the
            shared piece once, since it is identical in both. */}
        <View style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading">What changes.</AppText>
          {diff.changes.length === 0 ? (
            <AppText tone="muted">The two looks use the same pieces.</AppText>
          ) : (
            <View style={{ gap: spacing.md }}>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <AppText variant="caption" tone="muted" style={{ flex: 1 }}>Look 1</AppText>
                <AppText variant="caption" tone="muted" style={{ flex: 1 }}>Look 2</AppText>
              </View>
              {diff.changes.map((row) => (
                <View key={row.role} style={{ gap: 2 }}>
                  <AppText variant="metadata" tone="muted">{row.role}</AppText>
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <DiffValue value={row.valueA} />
                    <DiffValue value={row.valueB} />
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading">What stays.</AppText>
          {diff.stays.length === 0 ? (
            <AppText tone="muted">No shared pieces.</AppText>
          ) : (
            diff.stays.map((row) => (
              <View key={row.role} style={{ gap: 2 }}>
                <AppText variant="metadata" tone="muted">{row.role}</AppText>
                <AppText variant="secondaryBody">{row.valueA}</AppText>
              </View>
            ))
          )}
        </View>

        {/* Both stylists' notes, side by side in reading order — the
            rationale is part of the comparison, not only of the detail. */}
        <View style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading">Stylists&apos; notes.</AppText>
          {lookSections.map((section, index) => (
            <View key={section.look.requestId} style={{ gap: spacing.xs }}>
              <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
                Look {index + 1}
              </AppText>
              <StylistsNote
                whyItWorks={section.recommendation.whyItWorks}
                stylingDirection={section.recommendation.stylingDirection}
                fitNotes={section.recommendation.fitNotes}
              />
            </View>
          ))}
        </View>

        {/* Per-look full Anatomy behind disclosure (accordion: one open at
            a time). The header IS the title — the expanded content starts
            at the metadata line, so nothing repeats. */}
        {lookSections.map((section, index) => {
          const isExpanded = expandedRequestId === section.look.requestId;
          const savedId = buildSavedOutfitId(section.look.requestId, tier!, 0);
          const isSaved = savedOutfitIds.includes(savedId);
          const isSaving = savingRequestId === section.look.requestId;
          return (
            <View key={section.look.requestId} style={{ gap: spacing.md }}>
              <PressableScale
                scaleOnPress={false}
                accessibilityRole="button"
                accessibilityLabel={isExpanded ? `Hide Look ${index + 1} details` : `Show Look ${index + 1} details`}
                accessibilityState={{ expanded: isExpanded }}
                onPress={() => setExpandedRequestId(isExpanded ? null : section.look.requestId)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
                    Look {index + 1}
                  </AppText>
                  <AppText variant="sectionHeading">{section.editorialTitle}</AppText>
                </View>
                <AppIcon
                  name={isExpanded ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={theme.colors.mutedText}
                />
              </PressableScale>
              {isExpanded ? (
                <View style={{ gap: spacing.md }}>
                  <AppText variant="metadata" tone="muted">{formatTierLabel(section.recommendation.tier)}</AppText>
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <PrimaryButton
                      variant="secondary"
                      size="compact"
                      icon="bookmark"
                      label={isSaved ? 'Saved' : isSaving ? 'Saving' : 'Save'}
                      disabled={isSaved || isSaving}
                      loading={isSaving}
                      onPress={() => void handleSave(section.look)}
                      containerStyle={{ flex: 1 }}
                    />
                    <PrimaryButton
                      variant="secondary"
                      size="compact"
                      icon="calendar"
                      label="Add to week"
                      onPress={() => setWeekPickerRequestId(section.look.requestId)}
                      containerStyle={{ flex: 1 }}
                    />
                  </View>
                  <PiecesGrid
                    pieces={section.labeledPieces}
                    anchorImageUrl={section.anchorInfo.imageUrl}
                    isDirectWardrobeReference={!!section.recommendation.closetItemIds?.length}
                  />
                  <StylistsNote
                    whyItWorks={section.recommendation.whyItWorks}
                    stylingDirection={section.recommendation.stylingDirection}
                    fitNotes={section.recommendation.fitNotes}
                  />
                </View>
              ) : null}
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
