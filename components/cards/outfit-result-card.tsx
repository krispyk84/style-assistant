import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { buildTierHref } from '@/lib/look-route';
import { formatTierLabel } from '@/lib/outfit-utils';
import { buildSavedOutfitPreview, formatSavedPreviewDate } from '@/lib/saved-style-preview';
import type { SavedOutfit } from '@/types/style';
import { AppText } from '@/components/ui/app-text';
import { RemoteImagePanel, SKETCH_ASPECT_RATIO } from '@/components/ui/remote-image-panel';

type OutfitResultCardProps = {
  result: SavedOutfit;
  onDelete?: () => void;
  onAddToWeek?: () => void;
  /** Overrides the default "Saved [date]" line — e.g. "Created April 10". */
  dateLabel?: string;
  /** Opens the Immersive Outfit Viewer for this result — the caller tab builds the full swipeable collection (every card currently rendered) and the right initial index. */
  onViewImage?: () => void;
};

export function OutfitResultCard({ result, onDelete, onAddToWeek, dateLabel, onViewImage }: OutfitResultCardProps) {
  const { theme } = useTheme();
  const preview = buildSavedOutfitPreview(result);
  const sketchUri = result.recommendation.sketchImageUrl;
  const detailHref = buildTierHref(
    result.recommendation.tier,
    result.requestId,
    result.input,
    result.recommendation
  );

  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        overflow: 'hidden',
      }}>
      <View style={{ flexDirection: 'row', gap: spacing.md, paddingBottom: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
            <AppText variant="eyebrow">
              {formatTierLabel(result.recommendation.tier)}
              {result.input.weatherContext?.season ? ` · ${result.input.weatherContext.season}` : ''}
            </AppText>
          </View>
          <AppText variant="metadata" tone="subtle">{dateLabel ?? `Saved ${formatSavedPreviewDate(preview.savedAt)}`}</AppText>
        </View>
        {onDelete ? (
          <PressableScale
            onPress={onDelete}
            accessibilityRole="button"
            accessibilityLabel="Delete saved outfit"
            hitSlop={12}>
            <AppIcon color={theme.colors.danger} name="trash" size={20} />
          </PressableScale>
        ) : null}
      </View>

      <View style={{ gap: spacing.md, width: '100%' }}>
        {sketchUri ? (
          <RemoteImagePanel
            uri={sketchUri}
            aspectRatio={SKETCH_ASPECT_RATIO}
            minHeight={400}
            resizeMode="contain"
            borderRadius={0}
            fallbackTitle="Sketch unavailable"
            fallbackMessage="The saved illustration could not be displayed."
            onPressImage={onViewImage}
            imageAccessibilityLabel={preview.title}
          />
        ) : null}
        <Link href={detailHref} asChild>
          {/* Raw Pressable is a documented exception here: expo-router's
              Link asChild requires a pressable child to clone its onPress
              into; the tap navigates, so the navigation itself is the
              feedback. */}
          <Pressable>
            <View style={{ gap: spacing.xs, paddingHorizontal: spacing.lg }}>
              <AppText style={{ flexShrink: 1, width: '100%' }} variant="sectionHeading">
                {preview.title}
              </AppText>
              <AppText numberOfLines={1} tone="muted">
                {preview.subtitle}
              </AppText>
            </View>
          </Pressable>
        </Link>
      </View>
      {onAddToWeek ? (
        <View style={{ padding: spacing.lg, paddingTop: spacing.md }}>
          <PrimaryButton
            variant="secondary"
            size="compact"
            icon="calendar"
            label="Add to week"
            onPress={onAddToWeek}
          />
        </View>
      ) : null}
    </View>
  );
}
