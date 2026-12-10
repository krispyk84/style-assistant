import { Image, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { SelectedAnchor } from '@/app/trip-anchors-types';

type AutoPanelProps = {
  loadState: 'loading' | 'ready' | 'empty';
  anchors: SelectedAnchor[];
  numDays: number;
  onRetry: (anchor: SelectedAnchor) => void;
  onReplace: (anchor: SelectedAnchor) => void;
  onAddAnchor: () => void;
};

export function AutoPanel({
  loadState,
  anchors,
  numDays,
  onRetry,
  onReplace,
  onAddAnchor,
}: AutoPanelProps) {
  const { theme } = useTheme();

  if (loadState === 'loading') {
    return (
      <View style={{ alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.md }}>
        <VestureOrbit size="standard" accessibilityLabel="Selecting anchors from your closet" />
        <AppText tone="muted" variant="secondaryBody">
          Selecting anchors from your closet…
        </AppText>
      </View>
    );
  }

  if (loadState === 'empty' || anchors.length === 0) {
    return (
      <View style={{
        backgroundColor: theme.colors.subtleSurface,
        borderRadius: radius.lg,
        padding: spacing.lg,
        gap: spacing.sm,
        alignItems: 'center',
      }}>
        <AppIcon name="closet" color={theme.colors.subtleText} size={24} />
        <AppText tone="muted" variant="secondaryBody" style={{ textAlign: 'center' }}>
          No closet items available yet. Switch to Guided or Manual mode to pick anchors manually.
        </AppText>
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{
        backgroundColor: theme.colors.subtleSurface,
        borderRadius: radius.lg,
        padding: spacing.md,
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: spacing.sm,
      }}>
        <AppIcon name="sparkles" color={theme.colors.accent} size={13} />
        <AppText tone="muted" variant="metadata" style={{ flex: 1 }}>
          We will build your outfits around these core pieces. Use Try something else to swap any anchor.
        </AppText>
      </View>

      {anchors.map((anchor) => {
        const imageUri = anchor.source !== 'ai_suggested'
          ? (anchor.closetItemImageUrl ?? anchor.localImageUri ?? anchor.imageUrl)
          : undefined;
        const hasAlts = (anchor.alternates?.length ?? 0) > 0;
        return (
          <View
            key={anchor.id}
            style={{
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: radius.lg,
              borderWidth: 1,
              overflow: 'hidden',
            }}>
            {imageUri && (
              <Image
                source={{ uri: imageUri }}
                style={{ width: '100%', aspectRatio: 3 / 4 }}
                resizeMode="cover"
              />
            )}
            <View style={{ padding: spacing.lg, gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                <View style={{
                  backgroundColor: theme.colors.subtleSurface,
                  borderRadius: radius.pill,
                  paddingHorizontal: spacing.sm,
                  paddingVertical: 2,
                }}>
                  <AppText variant="eyebrow" tone="muted">
                    {anchor.category}
                  </AppText>
                </View>
              </View>
              {/* Slot guidance — what Vesture was looking for */}
              {anchor.slotLabel && (
                <AppText tone="muted" variant="metadata">
                  Looking for: {anchor.slotLabel}
                </AppText>
              )}
              <AppText variant="secondaryBody" style={{ fontFamily: theme.fonts.sansMedium }}>
                {anchor.source === 'ai_suggested' ? anchor.label : anchor.closetItemTitle ?? anchor.label}
              </AppText>
              {anchor.rationale && (
                <AppText tone="muted" variant="metadata">
                  {anchor.rationale}
                </AppText>
              )}
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
                <PressableScale
                  accessibilityLabel={hasAlts ? 'Try something else' : 'Only match'}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !hasAlts }}
                  disabled={!hasAlts}
                  onPress={() => onRetry(anchor)}
                  containerStyle={{ flex: 1, opacity: hasAlts ? 1 : 0.4 }}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                    backgroundColor: theme.colors.subtleSurface,
                    borderColor: hasAlts ? theme.colors.accent : theme.colors.border,
                    borderRadius: radius.lg,
                    borderWidth: 1,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: spacing.sm,
                  }}>
                  <AppIcon name="refresh" color={hasAlts ? theme.colors.accent : theme.colors.subtleText} size={12} />
                  <AppText
                    variant="metadata"
                    style={{
                      color: hasAlts ? theme.colors.accent : theme.colors.subtleText,
                      fontFamily: theme.fonts.sansMedium,
                    }}>
                    {hasAlts ? 'Try something else' : 'Only match'}
                  </AppText>
                </PressableScale>
                <PressableScale
                  accessibilityLabel="Replace manually"
                  accessibilityRole="button"
                  onPress={() => onReplace(anchor)}
                  containerStyle={{ flex: 1 }}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                    backgroundColor: theme.colors.subtleSurface,
                    borderColor: theme.colors.border,
                    borderRadius: radius.lg,
                    borderWidth: 1,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: spacing.sm,
                  }}>
                  <AppIcon name="swap" color={theme.colors.text} size={12} />
                  <AppText
                    variant="metadata"
                    style={{ color: theme.colors.text, fontFamily: theme.fonts.sansMedium }}>
                    Replace manually
                  </AppText>
                </PressableScale>
              </View>
            </View>
          </View>
        );
      })}

      {/* Add extra anchor piece */}
      {anchors.length < numDays + 3 && (
        <PressableScale
          accessibilityLabel="Add anchor piece"
          accessibilityRole="button"
          onPress={onAddAnchor}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: spacing.sm,
            backgroundColor: theme.colors.subtleSurface,
            borderRadius: radius.lg,
            borderColor: theme.colors.border,
            borderWidth: 1,
            borderStyle: 'dashed',
            paddingVertical: spacing.md,
          }}>
          <AppIcon name="add" color={theme.colors.mutedText} size={14} />
          <AppText tone="muted" variant="label">
            Add anchor piece
          </AppText>
        </PressableScale>
      )}
    </View>
  );
}
