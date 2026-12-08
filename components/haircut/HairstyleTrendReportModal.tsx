import { Modal, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { fontFamilies, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { HaircutTrendStyle } from '@/types/api';

type HairstyleTrendReportModalProps = {
  visible: boolean;
  isLoading: boolean;
  isGenerating: boolean;
  styles: HaircutTrendStyle[] | null;
  isStale: boolean;
  error: string | null;
  onClose: () => void;
};

export function HairstyleTrendReportModal({ visible, isLoading, isGenerating, styles, isStale, error, onClose }: HairstyleTrendReportModalProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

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
            // Matches FashionTrendReportModal's header exactly — modal content
            // renders outside the normal safe-area tree on iOS, so insets.top
            // can read as 0 here even though content draws under the status
            // bar — fall back to a fixed clearance if insets look unset.
            paddingTop: Math.max(insets.top, 50) + spacing.lg,
            paddingHorizontal: spacing.lg,
            paddingBottom: spacing.md,
          }}>
          <AppText variant="pageTitle" style={{ flex: 1 }}>Hairstyle Trend Report</AppText>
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
        ) : error || !styles ? (
          <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: spacing.lg }}>
            <AppText tone="muted" style={{ textAlign: 'center' }}>{error ?? 'No trend report available yet.'}</AppText>
          </View>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing.md, padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
            {isStale ? (
              <AppText tone="subtle" variant="metadata" style={{ fontFamily: fontFamilies.italic }}>
                Showing last season&apos;s report while this season&apos;s is being refreshed.
              </AppText>
            ) : null}
            {styles.map((style, index) => (
              <View
                key={style.key}
                style={{
                  borderTopColor: theme.colors.border,
                  borderTopWidth: index > 0 ? 1 : 0,
                  gap: spacing.xs,
                  paddingTop: index > 0 ? spacing.md : 0,
                }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between' }}>
                  <AppText variant="itemTitle" style={{ flex: 1 }}>{style.label}</AppText>
                  <View
                    style={{
                      backgroundColor: style.classification === 'trending' ? theme.colors.accent : theme.colors.subtleSurface,
                      borderRadius: radius.pill,
                      paddingHorizontal: spacing.sm,
                      paddingVertical: 2,
                    }}>
                    <AppText
                      variant="eyebrow"
                      style={{ color: style.classification === 'trending' ? theme.colors.inverseText : theme.colors.mutedText }}>
                      {style.classification === 'trending' ? 'Trending' : 'Classic'}
                    </AppText>
                  </View>
                </View>
                <AppText tone="muted" variant="secondaryBody">{style.summary}</AppText>
              </View>
            ))}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}
