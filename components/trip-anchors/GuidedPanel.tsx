import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { AnchorRecommendation, AnchorSlot } from '@/lib/trip-anchor-recommender';
import type { SelectedAnchor } from '@/app/trip-anchors-types';
import { AnchorChip } from './AnchorChip';

type GuidedPanelProps = {
  recommendation: AnchorRecommendation;
  guidedAnchors: Record<string, SelectedAnchor | undefined>;
  extraSlots: AnchorSlot[];
  numDays: number;
  onAddToSlot: (slotId: string) => void;
  onClearSlot: (slotId: string) => void;
  onAddExtraSlot: () => void;
};

export function GuidedPanel({
  recommendation,
  guidedAnchors,
  extraSlots,
  numDays,
  onAddToSlot,
  onClearSlot,
  onAddExtraSlot,
}: GuidedPanelProps) {
  const { theme } = useTheme();

  return (
    <View style={{ gap: spacing.md }}>
      {/* Summary card */}
      <View style={{
        backgroundColor: theme.colors.subtleSurface,
        borderRadius: radius.lg,
        padding: spacing.md,
        gap: spacing.xs,
      }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
          <AppIcon name="sparkles" color={theme.colors.accent} size={14} />
          <AppText tone="muted" variant="secondaryBody" style={{ flex: 1 }}>
            {recommendation.summary}
          </AppText>
        </View>
      </View>

      {/* Recommendation slots + extra slots */}
      {[...recommendation.slots, ...extraSlots].map((slot) => {
        const selected = guidedAnchors[slot.id];
        const isExtra = !recommendation.slots.some((s) => s.id === slot.id);
        return (
          <View
            key={slot.id}
            style={{
              backgroundColor: theme.colors.surface,
              borderColor: selected ? theme.colors.accent : theme.colors.border,
              borderRadius: radius.lg,
              borderWidth: 1,
              padding: spacing.lg,
              gap: spacing.sm,
            }}>
            {/* Slot header */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <View style={{
                backgroundColor: slot.required ? theme.colors.text : theme.colors.subtleSurface,
                borderRadius: radius.pill,
                paddingHorizontal: spacing.sm,
                paddingVertical: 2,
              }}>
                <AppText
                  variant="eyebrow"
                  style={{ color: slot.required ? theme.colors.inverseText : theme.colors.mutedText }}>
                  {isExtra ? 'Extra' : slot.required ? 'Required' : 'Optional'}
                </AppText>
              </View>
              <AppText variant="eyebrow" tone="muted">
                {slot.category}
              </AppText>
            </View>

            <AppText variant="secondaryBody" style={{ fontFamily: theme.fonts.sansMedium }}>
              {slot.label}
            </AppText>
            <AppText tone="muted" variant="metadata">
              {slot.rationale}
            </AppText>

            {/* Selected item preview */}
            {selected ? (
              <View style={{ gap: spacing.sm }}>
                <AnchorChip anchor={selected} onRemove={() => onClearSlot(slot.id)} />
                <PressableScale
                  accessibilityLabel="Replace item"
                  accessibilityRole="button"
                  onPress={() => onAddToSlot(slot.id)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <AppIcon name="refresh" color={theme.colors.accent} size={11} />
                  <AppText
                    variant="metadata"
                    style={{ color: theme.colors.accent, fontFamily: theme.fonts.sansMedium }}>
                    Replace item
                  </AppText>
                </PressableScale>
              </View>
            ) : (
              <PressableScale
                accessibilityLabel="Add anchor piece"
                accessibilityRole="button"
                onPress={() => onAddToSlot(slot.id)}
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
      })}

      {/* Add extra anchor slot */}
      {recommendation.slots.length + extraSlots.length < numDays + 3 && (
        <PressableScale
          accessibilityLabel="Add anchor piece"
          accessibilityRole="button"
          onPress={onAddExtraSlot}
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
