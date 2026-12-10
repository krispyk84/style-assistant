import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { useTheme } from '@/contexts/theme-context';

/** Both side slots are this wide so the title stays optically centred, whatever sits in the right slot. */
export const SCREEN_HEADER_SLOT_WIDTH = 44;
const BACK_ICON_SIZE = 24;
/** Lifts the 24pt chevron to the 44pt touch-target floor without growing the header row (which would shift every screen's content down). */
export const SCREEN_HEADER_BACK_HIT_SLOP = (44 - BACK_ICON_SIZE) / 2;

type ScreenHeaderProps = {
  /** Omit for a minimal back-only header (e.g. the canonical Outfit Details screen, which already states its own title/context beneath the illustration — repeating it here would be redundant). Sentence case; rendered in the `itemTitle` role, never an uppercase eyebrow. */
  title?: string;
  showBack?: boolean;
  /** Override the default router.back() — e.g. to step back one stage within a multi-stage flow. */
  onBack?: () => void;
  /** Optional trailing control (e.g. an ellipsis menu or a text action). Sits in a fixed 44pt-wide slot mirroring the back control; the control owns its own role and accessibility label. */
  rightAction?: ReactNode;
};

/**
 * Theme-aware (useTheme, not the static light `theme`) so the back chevron
 * and title follow dark mode — the static import rendered a #1C1C1E chevron
 * on a #000000 background (Phase 02A audit D21).
 */
export function ScreenHeader({ title, showBack = false, onBack, rightAction }: ScreenHeaderProps) {
  const { theme } = useTheme();

  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', minHeight: BACK_ICON_SIZE }}>
      <View style={{ alignItems: 'flex-start', width: SCREEN_HEADER_SLOT_WIDTH }}>
        {showBack ? (
          <PressableScale
            accessibilityLabel="Back"
            accessibilityRole="button"
            hitSlop={SCREEN_HEADER_BACK_HIT_SLOP}
            onPress={onBack ?? (() => router.back())}
            scaleOnPress={false}
            style={{ height: BACK_ICON_SIZE, width: BACK_ICON_SIZE }}
            testID="screen-header-back">
            <AppIcon color={theme.colors.text} name="chevron-left" size={BACK_ICON_SIZE} />
          </PressableScale>
        ) : null}
      </View>

      <View style={{ alignItems: 'center', flex: 1 }}>
        {title ? (
          <AppText numberOfLines={1} variant="itemTitle">
            {title}
          </AppText>
        ) : null}
      </View>

      <View style={{ alignItems: 'flex-end', width: SCREEN_HEADER_SLOT_WIDTH }}>{rightAction ?? null}</View>
    </View>
  );
}
