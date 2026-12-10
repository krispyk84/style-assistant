import { View } from 'react-native';

import { spacing } from '@/constants/theme';
import { VestureSignature } from '@/components/ui/vesture-signature';
import { SPLASH_WORDMARK_SIZE } from '@/app/(app)/home-header-logo-constants';
import { useTheme } from '@/contexts/theme-context';

type BrandSplashProps = {
  /** Hides this instance's own wordmark — used once the root layout's shrink-transition overlay wordmark has taken over, so there's no doubled wordmark. */
  hideLogo?: boolean;
};

/**
 * App-initialization screen (DESIGN.md → Motion, Loading & Progress → Vesture
 * Signature). Static `vesture` lettering with a pulsing vermilion period, and
 * nothing else: no spinner and no loading copy. The pulse alone is the
 * signal.
 *
 * Phase 02A removed the `messages` prop. It cycled through three status lines
 * every 2200 ms, which broke DESIGN.md's "never rotates through messages"
 * rule. It also showed different text in each of the three BrandSplash
 * instances the launch sequence passes through (`app/index.tsx`, then
 * `app/(app)/_layout.tsx`, then that layout's shrink overlay), so even one
 * fixed line per instance would still change in front of the user. Don't add
 * a message prop back. If startup ever needs words, use one fixed line from
 * DESIGN.md's loading-language table, the same in every instance.
 *
 * Theme-aware background: VestureSignature draws its lettering in the active
 * theme's text colour, so a hard-coded light background would make it
 * near-invisible when the user picks Dark.
 */
export function BrandSplash({ hideLogo }: BrandSplashProps) {
  const { theme } = useTheme();

  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: theme.colors.background,
        flex: 1,
        justifyContent: 'center',
        paddingHorizontal: spacing.xl,
      }}>
      {/* The shrink-transition overlay that takes over once the app is ready
          (app/(app)/_layout.tsx) renders its own plain, static wordmark,
          since by then loading is over. */}
      <View style={{ opacity: hideLogo ? 0 : 1 }}>
        <VestureSignature size={SPLASH_WORDMARK_SIZE} />
      </View>
    </View>
  );
}
