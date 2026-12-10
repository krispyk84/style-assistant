import { View } from 'react-native';
import { Image } from 'expo-image';

import { AppText } from '@/components/ui/app-text';
import { PrimaryButton } from '@/components/ui/primary-button';
import { fontFamilies, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { STYLISTS } from '@/lib/stylists';
import type { SecondOpinionResponse } from '@/types/api';

// ── Types ──────────────────────────────────────────────────────────────────────

export type StylistOpinionResultViewProps = {
  result: SecondOpinionResponse;
  onReset: () => void;
};

// ── Component ──────────────────────────────────────────────────────────────────

export function StylistOpinionResultView({ result, onReset }: StylistOpinionResultViewProps) {
  const { theme } = useTheme();
  const stylist = STYLISTS.find((s) => s.id === result.stylistId);

  return (
    <View style={{ gap: spacing.lg }}>
      {/* Stylist identity row */}
      {stylist ? (
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.md }}>
          <View
            style={{
              borderColor: theme.colors.border,
              borderRadius: radius.pill,
              borderWidth: 1,
              height: 56,
              overflow: 'hidden',
              width: 56,
            }}>
            <Image contentFit="cover" contentPosition="top" source={stylist.image} style={{ height: '100%', width: '100%' }} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="itemTitle">{stylist.name}</AppText>
            <AppText variant="metadata" tone="muted">Second Opinion</AppText>
          </View>
        </View>
      ) : null}

      {/* Perspective — the main conversational opinion */}
      <View
        style={{
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
          borderLeftWidth: 3,
          borderRadius: radius.lg,
          borderWidth: 1,
          padding: spacing.md,
        }}>
        <AppText tone="muted" style={{ fontFamily: fontFamilies.italic, lineHeight: 24 }}>
          &quot;{result.perspective}&quot;
        </AppText>
      </View>

      <PrimaryButton label="Ask another stylist" onPress={onReset} variant="secondary" />
    </View>
  );
}
