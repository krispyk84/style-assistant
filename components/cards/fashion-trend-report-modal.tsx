import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { FullscreenNavArrows } from '@/components/ui/fullscreen-nav-arrows';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { fontFamilies, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { hapticThumbsClear, hapticThumbsDown, hapticThumbsUp } from '@/lib/haptics';
import { formatTierLabel } from '@/lib/outfit-utils';
import type { SeasonalColorEntry, SeasonalTrendReportEntry, TrendFeedbackValue } from '@/types/api';

function setThumb(current: TrendFeedbackValue | null, next: 'up' | 'down', onSetFeedback: (feedback: TrendFeedbackValue | null) => void) {
  const value = current === next ? null : next;
  if (value === null) hapticThumbsClear();
  else if (value === 'up') hapticThumbsUp();
  else hapticThumbsDown();
  onSetFeedback(value);
}

type FashionTrendReportModalProps = {
  visible: boolean;
  isLoading: boolean;
  isGenerating: boolean;
  trends: SeasonalTrendReportEntry[] | null;
  isStale: boolean;
  error: string | null;
  onClose: () => void;
  /** Sets (feedback) or clears (null) this user's personal thumbs up/down on a trend. */
  onSetTrendFeedback: (trendName: string, feedback: TrendFeedbackValue | null) => void;
  isLoadingColors: boolean;
  isGeneratingColors: boolean;
  colors: SeasonalColorEntry[] | null;
  colorsError: string | null;
  /** Sets (feedback) or clears (null) this user's personal thumbs up/down on a colour. */
  onSetColorFeedback: (colorName: string, feedback: TrendFeedbackValue | null) => void;
};

// Only kind + name are stored — the url and index are always looked up live
// against the current trends/colors arrays (see viewableTrends/viewableColors
// below), so prev/next and the feedback thumbs all reflect the latest state.
type FullscreenItem = { kind: 'trend' | 'color'; name: string };

const LIFECYCLE_LABEL: Record<SeasonalTrendReportEntry['lifecycle'], string> = {
  emerging: 'Emerging',
  current: 'Current',
  established: 'Established',
  declining: 'Declining',
};

export function FashionTrendReportModal({
  visible, isLoading, isGenerating, trends, isStale, error, onClose, onSetTrendFeedback,
  isLoadingColors, isGeneratingColors, colors, colorsError, onSetColorFeedback,
}: FashionTrendReportModalProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [fullscreenItem, setFullscreenItem] = useState<FullscreenItem | null>(null);
  const [isInfoOpen, setIsInfoOpen] = useState(false);

  // Only sketches that are actually viewable belong in the prev/next cycle —
  // skipping straight over any still-pending or failed entries.
  const viewableTrends = trends?.filter((t) => t.sketchStatus === 'ready' && !!t.sketchImageUrl) ?? [];
  const viewableColors = colors?.filter((c) => c.sketchStatus === 'ready' && !!c.sketchImageUrl) ?? [];
  const activeList: { name: string; sketchImageUrl: string | null }[] =
    fullscreenItem?.kind === 'trend' ? viewableTrends : fullscreenItem?.kind === 'color' ? viewableColors : [];
  const activeIndex = fullscreenItem ? activeList.findIndex((item) => item.name === fullscreenItem.name) : -1;
  const activeEntry = activeIndex >= 0 ? activeList[activeIndex] : null;

  // Always looked up live from the current trends/colors arrays (rather than
  // snapshotted into fullscreenItem) so the fullscreen thumbs reflect the
  // latest state immediately after tapping them.
  const fullscreenFeedback =
    fullscreenItem?.kind === 'trend'
      ? trends?.find((t) => t.name === fullscreenItem.name)?.userFeedback ?? null
      : fullscreenItem?.kind === 'color'
        ? colors?.find((c) => c.name === fullscreenItem.name)?.userFeedback ?? null
        : null;

  function handleFullscreenFeedback(feedback: TrendFeedbackValue | null) {
    if (!fullscreenItem) return;
    if (fullscreenItem.kind === 'trend') onSetTrendFeedback(fullscreenItem.name, feedback);
    else onSetColorFeedback(fullscreenItem.name, feedback);
  }

  function goToFullscreenOffset(offset: number) {
    if (!fullscreenItem || activeIndex < 0) return;
    const nextEntry = activeList[activeIndex + offset];
    if (!nextEntry) return;
    setFullscreenItem({ kind: fullscreenItem.kind, name: nextEntry.name });
  }

  // A full-screen report, not a sheet — the outer Modal is a deliberate
  // full-screen presentation (02A contract: full-screen Modal where decided
  // and documented). Its safe-area fallback (Math.max(insets.top, 50)) is a
  // known pre-Swiss pattern kept as-is: the nested-SafeAreaProvider fix
  // needs a device check before the fallback can be dropped.
  return (
    <Modal animationType="slide" visible={visible} onRequestClose={onClose}>
      <View style={{ backgroundColor: theme.colors.background, flex: 1 }}>
        <View
          style={{
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: spacing.sm,
            justifyContent: 'space-between',
            // Modal content renders outside the normal safe-area tree on iOS, so
            // insets.top can read as 0 here even though content draws under the
            // status bar — fall back to a fixed clearance if insets look unset.
            paddingTop: Math.max(insets.top, 50) + spacing.lg,
            paddingHorizontal: spacing.lg,
            paddingBottom: spacing.md,
          }}>
          <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: spacing.xs }}>
            <AppText variant="pageTitle">Fashion Trend Report</AppText>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="About this report"
              hitSlop={13}
              onPress={() => setIsInfoOpen(true)}>
              <AppIcon color={theme.colors.mutedText} name="info" size={18} />
            </PressableScale>
          </View>
          <PressableScale accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={onClose}>
            <AppIcon color={theme.colors.subtleText} name="close" size={24} />
          </PressableScale>
        </View>

        {isLoading ? (
          <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: spacing.lg }}>
            <LoadingState
              label={
                isGenerating
                  ? "Putting this season's report together — this can take a few seconds."
                  : 'Loading your trend report.'
              }
            />
          </View>
        ) : error || !trends ? (
          <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: spacing.lg }}>
            <AppText tone="muted" style={{ textAlign: 'center' }}>{error ?? 'No trend report available yet.'}</AppText>
          </View>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing.md, padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
            <ColorPaletteSection
              isLoading={isLoadingColors}
              isGenerating={isGeneratingColors}
              colors={colors}
              error={colorsError}
              onSelectSketch={(name) => setFullscreenItem({ kind: 'color', name })}
            />
            {isStale ? (
              <AppText tone="subtle" variant="metadata" style={{ fontFamily: fontFamilies.italic }}>
                Showing last season&apos;s report while this season&apos;s is being refreshed.
              </AppText>
            ) : null}
            {trends.map((trend, index) => {
              const showSectionHeader = index === 0 || trends[index - 1]!.formality !== trend.formality;
              return (
                <View key={`${trend.name}-${index}`} style={{ gap: spacing.md }}>
                  {showSectionHeader ? (
                    <AppText variant="eyebrow" style={{ marginTop: index > 0 ? spacing.xs : 0 }}>
                      {formatTierLabel(trend.formality)}
                    </AppText>
                  ) : null}
                  <TrendRow
                    trend={trend}
                    showDivider={!showSectionHeader}
                    onSelectSketch={(name) => setFullscreenItem({ kind: 'trend', name })}
                    onSetFeedback={(feedback) => onSetTrendFeedback(trend.name, feedback)}
                  />
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* A single-item sketch's full view (contentFit="contain" below), not a
          complete-outfit illustration — so it stays a deliberate full-screen
          Modal rather than the Immersive Outfit Viewer, which needs an
          outfit-detail destination these trend sketches don't have. The
          chrome is on-image (onImageText), fixed white in both appearances,
          like the viewer's own canvas. */}
      <Modal
        animationType="fade"
        transparent
        visible={fullscreenItem !== null}
        onRequestClose={() => setFullscreenItem(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' }}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={12}
            onPress={() => setFullscreenItem(null)}
            style={{
              alignSelf: 'flex-end',
              // Modal content renders outside the normal safe-area tree on iOS, so
              // insets.top can read as 0 here even though the modal draws under the
              // status bar — fall back to a fixed clearance if insets look unset.
              paddingTop: Math.max(insets.top, 50) + spacing.sm,
              paddingHorizontal: spacing.lg,
              paddingBottom: spacing.sm,
            }}>
            <AppIcon color={theme.colors.onImageText} name="close" size={28} />
          </PressableScale>
          {fullscreenItem && activeEntry ? (
            <>
              <View style={{ flex: 1 }}>
                <Image contentFit="contain" source={{ uri: activeEntry.sketchImageUrl! }} style={{ flex: 1, width: '100%' }} />
                <FullscreenNavArrows
                  canGoPrev={activeIndex > 0}
                  canGoNext={activeIndex >= 0 && activeIndex < activeList.length - 1}
                  onPrev={() => goToFullscreenOffset(-1)}
                  onNext={() => goToFullscreenOffset(1)}
                />
              </View>
              <View style={{ alignItems: 'center', gap: spacing.md, paddingBottom: insets.bottom + spacing.lg, paddingHorizontal: spacing.lg }}>
                <AppText variant="itemTitle" style={{ color: theme.colors.onImageText, textAlign: 'center' }}>
                  {activeEntry.name}
                </AppText>
                <FullscreenFeedbackButtons feedback={fullscreenFeedback} onSetFeedback={handleFullscreenFeedback} />
              </View>
            </>
          ) : null}
        </View>
      </Modal>

      <InfoModal visible={isInfoOpen} onClose={() => setIsInfoOpen(false)} />
    </Modal>
  );
}

/** Explains what the report shows and what the thumbs do — presented through
    the canonical BottomSheetModal (02A contract), not a centered dialog. */
function InfoModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { theme } = useTheme();
  return (
    <BottomSheetModal visible={visible} onClose={onClose} accessibilityLabel="About this report">
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          padding: spacing.lg,
          paddingBottom: spacing.md,
        }}>
        <AppText variant="itemTitle">About this report</AppText>
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={11}
          onPress={onClose}>
          <AppIcon color={theme.colors.mutedText} name="close" size={22} />
        </PressableScale>
      </View>
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg, paddingTop: 0, paddingBottom: spacing.xl }}>
        <View style={{ gap: spacing.sm }}>
          <AppText variant="itemTitle">Season&apos;s Hottest Colors</AppText>
          <AppText tone="muted" variant="secondaryBody">
            This season&apos;s most significant colours. A colour marked &quot;Best for you&quot; is a genuine colour-analysis match
            for your own skin tone.
          </AppText>
        </View>

        <View style={{ gap: spacing.sm }}>
          <AppText variant="itemTitle">Trends</AppText>
          <AppText tone="muted" variant="secondaryBody">
            This season&apos;s most influential trends across Business, Smart Casual, and Casual dressing, each illustrated with a
            single hero piece.
          </AppText>
        </View>

        <View style={{ gap: spacing.sm }}>
          <AppText variant="itemTitle">The thumbs</AppText>
          <AppText tone="muted" variant="secondaryBody">
            Tap thumbs up or down on any trend or colour to set your own personal bias. A thumbs up slightly favours that pick in
            future outfits we create for you; a thumbs down slightly avoids it. Tap an already-set thumb again to clear it back to
            neutral.
          </AppText>
        </View>
      </ScrollView>
    </BottomSheetModal>
  );
}

function TrendRow({
  trend,
  showDivider,
  onSelectSketch,
  onSetFeedback,
}: {
  trend: SeasonalTrendReportEntry;
  showDivider: boolean;
  onSelectSketch: (name: string) => void;
  onSetFeedback: (feedback: TrendFeedbackValue | null) => void;
}) {
  const { theme } = useTheme();
  const isDirectional = trend.lifecycle === 'emerging' || trend.lifecycle === 'current';
  const isSketchReady = trend.sketchStatus === 'ready' && !!trend.sketchImageUrl;

  const thumbnail = (
    <View style={{ backgroundColor: theme.colors.card, borderRadius: radius.lg, height: 88, overflow: 'hidden', width: 66 }}>
      {isSketchReady ? (
        <Image contentFit="cover" source={{ uri: trend.sketchImageUrl! }} style={{ height: '100%', width: '100%' }} />
      ) : trend.sketchStatus === 'pending' || trend.sketchStatus === null ? (
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          <VestureOrbit size="small" />
        </View>
      ) : (
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          <AppIcon color={theme.colors.subtleText} name="sparkles" size={18} />
        </View>
      )}
    </View>
  );

  return (
    <View
      style={{
        borderTopColor: theme.colors.border,
        borderTopWidth: showDivider ? 1 : 0,
        flexDirection: 'row',
        gap: spacing.sm,
        paddingTop: showDivider ? spacing.md : 0,
      }}>
      {isSketchReady ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`View ${trend.name} illustration`}
          onPress={() => onSelectSketch(trend.name)}>
          {thumbnail}
        </PressableScale>
      ) : (
        thumbnail
      )}

      <View style={{ flex: 1, gap: spacing.xs }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between' }}>
          <AppText variant="itemTitle" style={{ flex: 1 }}>{trend.name}</AppText>
          <View
            style={{
              backgroundColor: isDirectional ? theme.colors.accent : theme.colors.subtleSurface,
              borderRadius: radius.pill,
              paddingHorizontal: spacing.sm,
              paddingVertical: 2,
            }}>
            <AppText
              variant="eyebrow"
              style={{ color: isDirectional ? theme.colors.inverseText : theme.colors.mutedText }}>
              {LIFECYCLE_LABEL[trend.lifecycle]}
            </AppText>
          </View>
        </View>
        <AppText tone="muted" variant="secondaryBody">{trend.summary}</AppText>
      </View>

      <FeedbackButtons feedback={trend.userFeedback} onSetFeedback={onSetFeedback} />
    </View>
  );
}

/** Personal thumbs up/down on a trend — tapping an already-selected thumb clears it back to neutral. */
function FeedbackButtons({
  feedback,
  onSetFeedback,
}: {
  feedback: TrendFeedbackValue | null;
  onSetFeedback: (feedback: TrendFeedbackValue | null) => void;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: spacing.xs, justifyContent: 'center' }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Thumbs up"
        accessibilityState={{ selected: feedback === 'up' }}
        hitSlop={8}
        onPress={() => setThumb(feedback, 'up', onSetFeedback)}
        style={{
          alignItems: 'center',
          backgroundColor: feedback === 'up' ? theme.colors.card : 'transparent',
          borderColor: feedback === 'up' ? theme.colors.accent : theme.colors.border,
          borderRadius: radius.pill,
          borderWidth: 1,
          padding: spacing.xs,
        }}>
        <AppIcon color={feedback === 'up' ? theme.colors.accent : theme.colors.mutedText} name="thumbs-up" size={14} />
      </PressableScale>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Thumbs down"
        accessibilityState={{ selected: feedback === 'down' }}
        hitSlop={8}
        onPress={() => setThumb(feedback, 'down', onSetFeedback)}
        style={{
          alignItems: 'center',
          backgroundColor: feedback === 'down' ? theme.colors.dangerSurface : 'transparent',
          borderColor: feedback === 'down' ? theme.colors.danger : theme.colors.border,
          borderRadius: radius.pill,
          borderWidth: 1,
          padding: spacing.xs,
        }}>
        <AppIcon color={feedback === 'down' ? theme.colors.danger : theme.colors.mutedText} name="thumbs-down" size={14} />
      </PressableScale>
    </View>
  );
}

/** Same thumbs up/down, styled for the black fullscreen viewer — horizontal, larger, light on dark. */
function FullscreenFeedbackButtons({
  feedback,
  onSetFeedback,
}: {
  feedback: TrendFeedbackValue | null;
  onSetFeedback: (feedback: TrendFeedbackValue | null) => void;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Thumbs up"
        accessibilityState={{ selected: feedback === 'up' }}
        hitSlop={10}
        onPress={() => setThumb(feedback, 'up', onSetFeedback)}
        style={{
          alignItems: 'center',
          backgroundColor: feedback === 'up' ? 'rgba(255,255,255,0.16)' : 'transparent',
          borderColor: feedback === 'up' ? theme.colors.onImageText : 'rgba(255,255,255,0.4)',
          borderRadius: radius.pill,
          borderWidth: 1,
          padding: spacing.sm,
        }}>
        <AppIcon color={theme.colors.onImageText} name="thumbs-up" size={20} />
      </PressableScale>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Thumbs down"
        accessibilityState={{ selected: feedback === 'down' }}
        hitSlop={10}
        onPress={() => setThumb(feedback, 'down', onSetFeedback)}
        style={{
          alignItems: 'center',
          backgroundColor: feedback === 'down' ? 'rgba(255,255,255,0.16)' : 'transparent',
          borderColor: feedback === 'down' ? theme.colors.onImageText : 'rgba(255,255,255,0.4)',
          borderRadius: radius.pill,
          borderWidth: 1,
          padding: spacing.sm,
        }}>
        <AppIcon color={theme.colors.onImageText} name="thumbs-down" size={20} />
      </PressableScale>
    </View>
  );
}

/** "This Season's Hottest Colors" — a horizontal swatch row atop the report. Loads independently of the trend list below it. */
function ColorPaletteSection({
  isLoading,
  isGenerating,
  colors,
  error,
  onSelectSketch,
}: {
  isLoading: boolean;
  isGenerating: boolean;
  colors: SeasonalColorEntry[] | null;
  error: string | null;
  onSelectSketch: (name: string) => void;
}) {
  if (isLoading) {
    return (
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <VestureOrbit size="small" />
        {isGenerating ? (
          <AppText tone="muted" variant="metadata" style={{ textAlign: 'center' }}>
            Putting this season&apos;s colours together.
          </AppText>
        ) : null}
      </View>
    );
  }

  if (error || !colors) {
    return null; // Non-critical section — fail quietly rather than block the rest of the report.
  }

  return <ColorSwatchRow colors={colors} onSelectSketch={onSelectSketch} />;
}

// Rough threshold for "probably more than fits on one screen" — good enough
// to decide whether the scroll hint is worth showing at all; exact per-device
// fit doesn't matter since the hint disappears the moment the user scrolls.
const COLOR_ROW_SCROLL_HINT_THRESHOLD = 4;

function ColorSwatchRow({
  colors,
  onSelectSketch,
}: {
  colors: SeasonalColorEntry[];
  onSelectSketch: (name: string) => void;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <AppText variant="eyebrow">Season&apos;s Hottest Colors</AppText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.md }}>
        {colors.map((color) => (
          <ColorSwatchCard key={color.name} color={color} onSelectSketch={onSelectSketch} />
        ))}
      </ScrollView>
      {colors.length > COLOR_ROW_SCROLL_HINT_THRESHOLD ? (
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 2, justifyContent: 'flex-end' }}>
          <AppText tone="subtle" variant="metadata">Scroll for more</AppText>
          <AppIcon color={theme.colors.subtleText} name="chevron-right" size={12} />
        </View>
      ) : null}
    </View>
  );
}

function ColorSwatchCard({
  color,
  onSelectSketch,
}: {
  color: SeasonalColorEntry;
  onSelectSketch: (name: string) => void;
}) {
  const { theme } = useTheme();
  const isSketchReady = color.sketchStatus === 'ready' && !!color.sketchImageUrl;

  const swatch = (
    <View
      style={{
        backgroundColor: color.hex,
        borderColor: color.bestSuitedForUser ? theme.colors.accent : theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: color.bestSuitedForUser ? 2 : 1,
        height: 84,
        overflow: 'hidden',
        width: 84,
      }}>
      {isSketchReady ? (
        <Image contentFit="cover" source={{ uri: color.sketchImageUrl! }} style={{ height: '100%', width: '100%' }} />
      ) : color.sketchStatus === 'pending' || color.sketchStatus === null ? (
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          <VestureOrbit size="small" color="#FFFFFF" />
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={{ gap: 4, width: 84 }}>
      {isSketchReady ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`View ${color.name} illustration`}
          onPress={() => onSelectSketch(color.name)}>
          {swatch}
        </PressableScale>
      ) : (
        swatch
      )}
      <AppText variant="label" numberOfLines={2}>
        {color.name}
      </AppText>
      {color.bestSuitedForUser ? (
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 3 }}>
          <AppIcon color={theme.colors.accent} name="sparkles" size={10} />
          <AppText variant="caption" style={{ color: theme.colors.accent }} numberOfLines={1}>
            Best for you
          </AppText>
        </View>
      ) : null}
    </View>
  );
}
