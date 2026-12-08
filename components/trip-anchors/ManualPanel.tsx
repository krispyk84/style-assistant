import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { AnchorCategory, AnchorRecommendation } from '@/lib/trip-anchor-recommender';
import type { SelectedAnchor } from '@/app/trip-anchors-types';
import { AnchorChip } from './AnchorChip';

type ManualPanelProps = {
  anchors: SelectedAnchor[];
  recommendation: AnchorRecommendation;
  numDays: number;
  onAdd: () => void;
  onRemove: (id: string) => void;
};

const HINT_CATEGORIES: AnchorCategory[] = ['top', 'bottom', 'shoes', 'outerwear', 'bag'];

export function ManualPanel({ anchors, recommendation, numDays, onAdd, onRemove }: ManualPanelProps) {
  const { theme } = useTheme();
  const cap = numDays + 3;
  const atCap = anchors.length >= cap;

  return (
    <View style={{ gap: spacing.md }}>
      {/* Guidance bar */}
      <View style={{
        backgroundColor: theme.colors.subtleSurface,
        borderRadius: radius.lg,
        padding: spacing.md,
        gap: spacing.xs,
      }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <AppIcon name="sparkles" color={theme.colors.accent} size={13} />
          <AppText tone="muted" variant="metadata" style={{ flex: 1, fontFamily: theme.fonts.sansMedium }}>
            Recommended for this trip: {recommendation.minCount}–{recommendation.maxCount} anchors
          </AppText>
        </View>
        <AppText tone="subtle" variant="caption" style={{ marginLeft: spacing.lg + spacing.sm }}>
          Up to {cap} anchors for a {numDays}-day trip.
        </AppText>
      </View>

      {/* Hint chips */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {HINT_CATEGORIES.map((cat) => {
          const hasCat = anchors.some((a) => a.category === cat);
          return (
            <View
              key={cat}
              style={{
                backgroundColor: hasCat ? theme.colors.text : theme.colors.subtleSurface,
                borderRadius: radius.pill,
                paddingHorizontal: spacing.sm,
                paddingVertical: 3,
              }}>
              <AppText
                variant="caption"
                style={{ color: hasCat ? theme.colors.inverseText : theme.colors.subtleText }}>
                {hasCat ? '✓ ' : ''}{cat}
              </AppText>
            </View>
          );
        })}
      </View>

      {/* Selected anchors */}
      {anchors.map((anchor) => (
        <AnchorChip key={anchor.id} anchor={anchor} onRemove={() => onRemove(anchor.id)} />
      ))}

      {/* Add button */}
      {!atCap && (
        <PressableScale
          accessibilityLabel="Add anchor piece"
          accessibilityRole="button"
          onPress={onAdd}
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

      {atCap && (
        <AppText variant="metadata" style={{ color: theme.colors.accent, textAlign: 'center' }}>
          You have reached the maximum number of anchors for this trip.
        </AppText>
      )}
    </View>
  );
}
