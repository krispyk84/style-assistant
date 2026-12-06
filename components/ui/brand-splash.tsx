import { View } from 'react-native';
import { useEffect, useState } from 'react';

import { spacing, theme } from '@/constants/theme';
import { AppText } from '@/components/ui/app-text';
import { VestureSignature } from '@/components/ui/vesture-signature';
import { SPLASH_WORDMARK_SIZE } from '@/app/(app)/home-header-logo-constants';

type BrandSplashProps = {
  subtitle?: string;
  messages?: string[];
  /** Hides this instance's own wordmark — used once the root layout's shrink-transition overlay wordmark has taken over, so there's no doubled wordmark. */
  hideLogo?: boolean;
};

export function BrandSplash({ subtitle, messages, hideLogo }: BrandSplashProps) {
  const [messageIndex, setMessageIndex] = useState(0);
  const activeSubtitle = messages?.length ? messages[Math.min(messageIndex, messages.length - 1)] : subtitle;

  useEffect(() => {
    if (!messages?.length || messages.length === 1) {
      return;
    }

    const timeout = setInterval(() => {
      setMessageIndex((current) => (current < messages.length - 1 ? current + 1 : current));
    }, 2200);

    return () => clearInterval(timeout);
  }, [messages]);

  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: theme.colors.background,
        flex: 1,
        justifyContent: 'center',
        paddingHorizontal: spacing.xl,
      }}>
      {/* Wordmark centered on its own — subtitle text below is out of flow so it cannot shift it.
          Vesture Signature (a pulsing vermilion period, static lettering) while this screen is
          actually showing — the shrink-transition overlay that takes over once the app is ready
          (app/(app)/_layout.tsx) renders its own plain, static wordmark, since by then loading is over. */}
      <View style={{ opacity: hideLogo ? 0 : 1 }}>
        <VestureSignature size={SPLASH_WORDMARK_SIZE} />
      </View>
      {activeSubtitle ? (
        <View
          style={{
            alignItems: 'center',
            bottom: spacing.xl * 2,
            left: spacing.xl,
            position: 'absolute',
            right: spacing.xl,
          }}>
          <AppText tone="muted" style={{ maxWidth: 260, textAlign: 'center' }}>
            {activeSubtitle}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}
