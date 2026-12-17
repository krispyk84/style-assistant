import { Image } from 'expo-image';

import { AppIcon } from '@/components/ui/app-icon';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { useTheme } from '@/contexts/theme-context';
import { radius, spacing } from '@/constants/theme';
import type { MatchTier } from '@/lib/closet-match';
import type { ClosetItem } from '@/types/closet';

type ClosetItemSheetProps = {
  item: ClosetItem | null;
  /** The outfit piece suggestion this item was matched against (shown above the image). */
  suggestion: string;
  onClose: () => void;
  /** True while a rematch is in flight — shows a loading spinner instead of item content. */
  isRematching?: boolean;
  /** Pre-set thumb value for this specific match (persisted). */
  thumbsFeedback?: 'up' | 'down' | null;
  /** Called when thumbs-up is tapped. Sheet stays open. */
  onThumbsUp?: () => void;
  /** Called when thumbs-down is tapped. Sheet stays open while rematching. */
  onThumbsDown?: () => void;
  /** 0–100 confidence score for this match. Shown above thumbs when provided. */
  confidencePercent?: number;
  /** Gate-based tier of the fuzzy match ('exact' | 'close' | 'alternative') — drives the caption under "Matching for". Null for a direct reference or when the local scorer did not tier the pair. */
  matchTier?: MatchTier | null;
  /** True when this is a direct wardrobe reference (not a fuzzy closet-match) — adds a short explanatory caption clarifying why a non-direct match was chosen. */
  isDirectReference?: boolean;
};

/**
 * Read-only bottom sheet for previewing a matched closet item.
 * Includes per-match thumbs feedback when callbacks are provided.
 * Stays open during rematch — shows a spinner while loading, then the new item.
 *
 * Presented through the shared BottomSheetModal (Phase 02A contract), which
 * owns the motion tokens, Reduce Motion, drag-to-dismiss, safe-area insets
 * and backdrop. The parent mounts this component only while the sheet is
 * open and unmounts it in `onClose`, so the sheet keeps a local `visible`
 * flag and reports `onClose` only from `onDismissed` — after the exit
 * animation — rather than being torn down mid-slide (the
 * WeekDayActionsSheet pattern).
 */
export function ClosetItemSheet({
  item,
  suggestion,
  onClose,
  isRematching = false,
  thumbsFeedback = null,
  onThumbsUp,
  onThumbsDown,
  confidencePercent,
  matchTier = null,
  isDirectReference = true,
}: ClosetItemSheetProps) {
  const { theme } = useTheme();
  const [localThumb, setLocalThumb] = useState<'up' | 'down' | null>(thumbsFeedback);
  const [visible, setVisible] = useState(true);

  // Reset thumbs state when the matched item changes (e.g. after a rematch)
  useEffect(() => {
    setLocalThumb(thumbsFeedback ?? null);
  // item?.id changing means a new item was slotted in
  }, [item?.id, thumbsFeedback]);

  function handleThumbsUp() {
    const next = localThumb === 'up' ? null : 'up';
    setLocalThumb(next);
    if (next === 'up') onThumbsUp?.();
  }

  function handleThumbsDown() {
    if (localThumb === 'down' || isRematching) return;
    setLocalThumb('down');
    onThumbsDown?.();
    // Sheet stays open — parent will update `item` and `isRematching` as the rematch runs
  }

  const hasFeedback = onThumbsUp !== undefined || onThumbsDown !== undefined;
  const showConfidence = confidencePercent !== undefined && !isRematching && item !== null;

  return (
    <BottomSheetModal
      visible={visible}
      onClose={() => setVisible(false)}
      onDismissed={onClose}
      maxHeight="80%"
      accessibilityLabel="Closet item match">
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg, paddingBottom: spacing.xl * 2 }}>

        {/* Header */}
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
            <AppIcon color={theme.colors.accent} name="check-circle" size={16} />
            <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
              In Your Closet
            </AppText>
          </View>
          <PressableScale
            scaleOnPress={false}
            hitSlop={11}
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={() => setVisible(false)}
            style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }}>
            <AppIcon color={theme.colors.mutedText} name="close" size={22} />
          </PressableScale>
        </View>

        {/* What this item is matching against */}
        <View style={{ gap: 2 }}>
          <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
            Matching for
          </AppText>
          <AppText variant="secondaryBody">{suggestion}</AppText>
          {/* Project Swiss ER01: tone="muted" — a closet-match state is real
              information, not decoration. */}
          {!isDirectReference && !isRematching && item !== null ? (
            <AppText variant="metadata" tone="muted">
              {matchTier === 'exact'
                ? 'Exact match from your closet.'
                : matchTier === 'close'
                  ? 'Close match from your closet.'
                  : matchTier === 'alternative'
                    ? 'Alternative from your closet.'
                    : 'The highest-ranked match from your closet.'}
            </AppText>
          ) : null}
        </View>

        {/* Item image / loading / no-match */}
        <View
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.card,
            borderRadius: radius.lg,
            height: 240,
            justifyContent: 'center',
            overflow: 'hidden',
          }}>
          {isRematching ? (
            <View style={{ alignItems: 'center', gap: spacing.sm }}>
              <VestureOrbit size="standard" accessibilityLabel="Finding a better match" />
              <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>
                Finding a better match...
              </AppText>
            </View>
          ) : item === null ? (
            <View style={{ alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg }}>
              <AppIcon color={theme.colors.subtleText} name="search" size={32} />
              <AppText variant="secondaryBody" tone="muted" style={{ textAlign: 'center' }}>
                No suitable match could be found.
              </AppText>
            </View>
          ) : (() => {
            const primaryUri = item.sketchImageUrl ?? item.uploadedImageUrl ?? null;
            if (primaryUri) {
              return (
                <Image
                  contentFit="contain"
                  source={{ uri: primaryUri }}
                  style={{ height: '100%', width: '100%' }}
                />
              );
            }
            if (item.sketchStatus === 'pending') {
              return (
                <View style={{ alignItems: 'center', gap: spacing.sm }}>
                  <AppIcon color={theme.colors.subtleText} name="clock" size={32} />
                  <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>
                    Sketch generating...
                  </AppText>
                </View>
              );
            }
            return <AppIcon color={theme.colors.subtleText} name="shirt" size={40} />;
          })()}
        </View>

        {/* Item details — hidden while rematching or when no match */}
        {!isRematching && item !== null ? (
          <View style={{ gap: spacing.md }}>
            <LabelRow label="Title" value={item.title} />
            <LabelRow label="Category" value={item.category} />
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <LabelRow label="Brand" value={item.brand || '—'} />
              </View>
              <View style={{ flex: 1 }}>
                <LabelRow label="Size" value={item.size || '—'} />
              </View>
            </View>
          </View>
        ) : null}

        {/* Match Confidence Score — shown above thumbs when available */}
        {showConfidence ? (
          <View style={{ gap: spacing.xs }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
                Match Confidence Score
              </AppText>
              <AppText variant="label">
                {confidencePercent}%
              </AppText>
            </View>
            <View style={{ backgroundColor: theme.colors.border, borderRadius: radius.sm, height: 6, overflow: 'hidden' }}>
              <View
                style={{
                  backgroundColor: confidencePercent! >= 70 ? theme.colors.accent : confidencePercent! >= 40 ? theme.colors.mutedText : theme.colors.danger,
                  borderRadius: radius.sm,
                  height: '100%',
                  width: `${confidencePercent}%`,
                }}
              />
            </View>
          </View>
        ) : null}

        {/* Per-match thumbs feedback — only shown when callbacks are provided and not rematching */}
        {hasFeedback && !isRematching && item !== null ? (
          <View style={{
            alignItems: 'center',
            flexDirection: 'row',
            gap: spacing.sm,
            paddingTop: spacing.xs,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
          }}>
            <AppText variant="label" tone="muted" style={{ flex: 1 }}>Was this a good match?</AppText>
            <PressableScale
              scaleOnPress={false}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Good match"
              accessibilityState={{ selected: localThumb === 'up' }}
              onPress={handleThumbsUp}
              style={{
                alignItems: 'center',
                backgroundColor: localThumb === 'up' ? theme.colors.card : 'transparent',
                borderColor: localThumb === 'up' ? theme.colors.accent : theme.colors.border,
                borderRadius: radius.pill,
                borderWidth: 1,
                paddingHorizontal: spacing.sm,
                paddingVertical: spacing.xs,
              }}>
              <AppIcon
                color={localThumb === 'up' ? theme.colors.accent : theme.colors.mutedText}
                name="thumbs-up"
                size={16}
              />
            </PressableScale>
            <PressableScale
              scaleOnPress={false}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Not a good match"
              accessibilityState={{ selected: localThumb === 'down' }}
              onPress={handleThumbsDown}
              style={{
                alignItems: 'center',
                backgroundColor: localThumb === 'down' ? theme.colors.dangerSurface : 'transparent',
                borderColor: localThumb === 'down' ? theme.colors.danger : theme.colors.border,
                borderRadius: radius.pill,
                borderWidth: 1,
                paddingHorizontal: spacing.sm,
                paddingVertical: spacing.xs,
              }}>
              <AppIcon
                color={localThumb === 'down' ? theme.colors.danger : theme.colors.mutedText}
                name="thumbs-down"
                size={16}
              />
            </PressableScale>
          </View>
        ) : null}
      </ScrollView>
    </BottomSheetModal>
  );
}

function LabelRow({ label, value }: { label: string; value: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
        {label}
      </AppText>
      <AppText variant="body">
        {value}
      </AppText>
    </View>
  );
}
