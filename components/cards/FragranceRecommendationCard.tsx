import { Image } from 'expo-image';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { FragranceRecommendationDto } from '@/types/fragrance';

export type FragranceRecommendationCardProps = {
  recommendations: FragranceRecommendationDto[];
};

/**
 * Shared, compact fragrance-pairing card reused across every outfit-result
 * surface (Create Look / Ask a Stylist, Trip results, Generate 5 Outfits).
 * Renders up to 3 recommendations (however many the caller was given —
 * fewer only when the closet's own eligible-fragrance pool is smaller).
 * Callers render this ONLY when their own recommendations array is
 * non-empty — this component never fetches or decides eligibility itself,
 * it only displays what it's given.
 */
export function FragranceRecommendationCard({ recommendations }: FragranceRecommendationCardProps) {
  const { theme } = useTheme();

  return (
    <View
      style={{
        backgroundColor: theme.colors.subtleSurface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        gap: spacing.sm,
        padding: spacing.sm,
      }}>
      <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
        {recommendations.length > 1 ? 'Suggested Fragrances' : 'Suggested Fragrance'}
      </AppText>

      {recommendations.map((recommendation) => (
        <View
          key={recommendation.userFragranceId}
          style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.card,
              borderRadius: radius.md,
              height: 44,
              justifyContent: 'center',
              overflow: 'hidden',
              width: 44,
            }}>
            {recommendation.bottleSketchUrl ? (
              <Image contentFit="cover" source={{ uri: recommendation.bottleSketchUrl }} style={{ height: '100%', width: '100%' }} />
            ) : (
              <AppIcon color={theme.colors.subtleText} name="tag" size={16} />
            )}
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <AppText variant="label" numberOfLines={1}>
              {recommendation.brand} — {recommendation.name}
            </AppText>
            <AppText variant="caption" numberOfLines={2} tone="muted">
              {recommendation.reason}
            </AppText>
          </View>
        </View>
      ))}
    </View>
  );
}
