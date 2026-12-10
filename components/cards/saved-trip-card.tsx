import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { countryFlag, formatTripDateRange } from '@/lib/saved-style-preview';
import type { SavedTripSummary } from '@/services/saved-trips';

type Props = {
  trip: SavedTripSummary;
  onPress: () => void;
  onDelete: () => void;
};

export function SavedTripCard({ trip, onPress, onDelete }: Props) {
  const { theme } = useTheme();
  const flag = countryFlag(trip.country);

  return (
    <PressableScale
      accessibilityLabel={`${trip.destination}, ${formatTripDateRange(trip.departureDate, trip.returnDate)}`}
      accessibilityRole="button"
      onPress={onPress}
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        overflow: 'hidden',
      }}>

      {/* Main content */}
      <View style={{ padding: spacing.lg, gap: spacing.sm }}>

        {/* Top row: destination + delete */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, gap: 3, paddingRight: spacing.md }}>
            <AppText variant="itemTitle">
              {flag ? `${flag} ` : ''}{trip.destination}
            </AppText>
            <AppText tone="muted" variant="secondaryBody">
              {formatTripDateRange(trip.departureDate, trip.returnDate)}
            </AppText>
          </View>
          <PressableScale
            accessibilityLabel={`Delete ${trip.destination} trip`}
            accessibilityRole="button"
            onPress={onDelete}
            hitSlop={11}
            style={{ padding: 4 }}>
            <AppIcon name="trash" color={theme.colors.subtleText} size={16} />
          </PressableScale>
        </View>

        {/* Meta pills */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          <View style={{
            backgroundColor: theme.colors.subtleSurface,
            borderRadius: radius.pill,
            paddingHorizontal: spacing.sm,
            paddingVertical: 3,
          }}>
            <AppText tone="muted" variant="caption">
              {trip.travelParty}
            </AppText>
          </View>
          <View style={{
            backgroundColor: theme.colors.subtleSurface,
            borderRadius: radius.pill,
            paddingHorizontal: spacing.sm,
            paddingVertical: 3,
          }}>
            <AppText tone="muted" variant="caption">
              {trip.dayCount} {trip.dayCount === 1 ? 'day' : 'days'}
            </AppText>
          </View>
          {trip.climateLabel ? (
            <View style={{
              backgroundColor: theme.colors.subtleSurface,
              borderRadius: radius.pill,
              paddingHorizontal: spacing.sm,
              paddingVertical: 3,
            }}>
              <AppText tone="muted" variant="caption">
                {trip.climateLabel}
              </AppText>
            </View>
          ) : null}
        </View>

        {/* Arrow */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: 2 }}>
          <AppIcon name="arrow-right" color={theme.colors.subtleText} size={14} />
        </View>
      </View>
    </PressableScale>
  );
}
