import { Pressable, View } from 'react-native';
import { Link } from 'expo-router';

import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { buildTierHref } from '@/lib/look-route';
import { formatTierLabel } from '@/lib/outfit-utils';
import type { WeekForecastDay } from '@/services/weather/current-weather-service';
import type { TemperatureUnit } from '@/types/profile';
import type { WeekPlannedOutfit } from '@/types/style';
import { WEEK_THUMBNAIL_WIDTH, WeekDateColumn, WeekWeatherBadge, weekRowDividerStyle } from './week-row-primitives';

// ── Props ─────────────────────────────────────────────────────────────────────

type WeekDay = { dayKey: string; dayLabel: string };

export type WeekDayCardProps = {
  day: WeekDay;
  assignment?: WeekPlannedOutfit;
  forecast?: WeekForecastDay;
  temperatureUnit: TemperatureUnit;
  isSaved: boolean;
  isSaving: boolean;
  onSave: () => void;
  onRemove: () => void;
};

// ── Row ───────────────────────────────────────────────────────────────────────
// A disciplined calendar row (DESIGN.md's Week brief), not a boxed card:
// a fixed-width date column, the day's content, and a hairline separator --
// unplanned days occupy a fraction of the vertical space a planned one does.

export function WeekDayCard({
  day,
  assignment,
  forecast,
  temperatureUnit,
  isSaved,
  isSaving,
  onSave,
  onRemove,
}: WeekDayCardProps) {
  const { theme } = useTheme();
  const viewer = useImmersiveViewer();

  // ── Unplanned — compact row, tapping it opens the generic create flow ──
  if (!assignment) {
    return (
      <Link href={{ pathname: '/create-look', params: { fresh: String(Date.now()) } }} asChild>
        <PressableScale
          style={[
            weekRowDividerStyle(theme.colors.border),
            { alignItems: 'center', flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.sm },
          ]}>
          <WeekDateColumn dayKey={day.dayKey} />
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppText tone="subtle">Unplanned</AppText>
            {forecast ? <WeekWeatherBadge forecast={forecast} temperatureUnit={temperatureUnit} /> : null}
          </View>
          <AppIcon color={theme.colors.subtleText} name="add" size={16} />
        </PressableScale>
      </Link>
    );
  }

  // ── Planned — thumbnail, title/tier, compact weather + save, remove ──
  const detailHref = buildTierHref(
    assignment.recommendation.tier,
    assignment.requestId,
    assignment.input,
    assignment.recommendation,
  );

  return (
    <Link href={detailHref} asChild>
      <PressableScale
        style={[
          weekRowDividerStyle(theme.colors.border),
          { alignItems: 'center', flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md },
        ]}>
        <WeekDateColumn dayKey={day.dayKey} />

        <View style={{ flex: 1, gap: spacing.xs }}>
          <AppText variant="sectionTitle" numberOfLines={1}>{assignment.recommendation.title}</AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppText tone="muted" style={{ fontSize: 13 }}>{formatTierLabel(assignment.recommendation.tier)}</AppText>
            {forecast ? <WeekWeatherBadge forecast={forecast} temperatureUnit={temperatureUnit} /> : null}
          </View>
          <Pressable
            disabled={isSaved}
            accessibilityRole="button"
            accessibilityLabel={isSaved ? 'Already saved to looks' : 'Save outfit to looks'}
            onPress={(event) => {
              event.stopPropagation();
              if (!isSaved) onSave();
            }}
            style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs, paddingVertical: 2 }}>
            <AppIcon
              color={isSaved ? theme.colors.subtleText : theme.colors.mutedText}
              name={isSaved ? 'bookmark-filled' : 'bookmark'}
              size={13}
            />
            <AppText tone={isSaved ? 'subtle' : 'muted'} style={{ fontSize: 12 }}>
              {isSaved ? 'Saved' : isSaving ? 'Saving...' : 'Save outfit'}
            </AppText>
          </Pressable>
        </View>

        <View style={{ width: WEEK_THUMBNAIL_WIDTH, borderRadius: radius.md, overflow: 'hidden' }}>
          <GeneratedSketchPanel
            mode="compact"
            status={assignment.recommendation.sketchStatus}
            imageUrl={assignment.recommendation.sketchImageUrl}
            aspectRatio={4 / 5}
            resizeMode="cover"
            imageAccessibilityLabel={assignment.recommendation.title}
            onPressImage={
              assignment.recommendation.sketchImageUrl
                ? () =>
                    viewer.open({
                      looks: [
                        {
                          id: assignment.requestId,
                          imageUrl: assignment.recommendation.sketchImageUrl!,
                          accessibilityLabel: assignment.recommendation.title,
                          detail: {
                            title: assignment.recommendation.title,
                            subtitle: formatTierLabel(assignment.recommendation.tier),
                            whyItWorks: assignment.recommendation.whyItWorks,
                            fitNotes: assignment.recommendation.fitNotes,
                          },
                          // This row's thumbnail is only a glimpse — no
                          // inline garment breakdown on Week itself — so
                          // "Outfit details" from the viewer genuinely
                          // navigates there, reusing the exact href the
                          // row itself already links to.
                          detailHref,
                        },
                      ],
                    })
                : undefined
            }
          />
        </View>

        <Pressable
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Remove from this day"
          onPress={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          style={{ alignItems: 'center', height: 24, justifyContent: 'center', width: 24 }}>
          <AppIcon color={theme.colors.mutedText} name="close" size={14} />
        </Pressable>
      </PressableScale>
    </Link>
  );
}
