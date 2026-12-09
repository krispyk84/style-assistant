import { Animated, StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { SartorialWitEntry } from '@/lib/sartorial-wit';

import { AppText } from './app-text';

/**
 * Sartorial Wit — presentational only (DESIGN.md's "Sartorial Wit"
 * subsection). Renders one quotation plus the "Vesture — On style."
 * sign-off. No timer, no data, no network: the hook
 * (`hooks/use-sartorial-wit.ts`) owns rotation and drives `opacity`;
 * this component only applies it.
 *
 * Decorative by design: the wrapper is aria-hidden
 * (`accessible={false}`, `accessibilityElementsHidden` on iOS,
 * `importantForAccessibility="no-hide-descendants"` on Android), never
 * focusable, and never announced on rotation. The operational status
 * line above it stays the accessible content.
 *
 * Layout stability: the container has a pinned `minHeight` sized for
 * two lines at the `quote` role (14/20 → 40 pt) plus the vermilion
 * hairline rule plus the one-line `metadata` sign-off (12/16 → 16 pt),
 * so nothing above or below the quotation moves when it changes. The
 * quotation itself is capped at two lines with tail ellipsis — every
 * library entry is ≤ 140 characters, so nothing wraps to a third line.
 *
 * The short vermilion hairline above the sign-off is the only vermilion
 * in the block (and the only accent besides the loader's own Orbit dot).
 * Everything else is theme tokens, so dark mode works.
 */

// Two lines at the `quote` role's 20 pt line height.
const QUOTE_MIN_HEIGHT = 40;
// One line at the `metadata` role's 16 pt line height.
const SIGN_OFF_HEIGHT = 16;
// The vermilion hairline rule.
const RULE_HEIGHT = 1;

export function SartorialWit({ entry, opacity }: { entry: SartorialWitEntry; opacity: Animated.Value }) {
  const { theme } = useTheme();
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.container}>
      <Animated.View style={[styles.quoteWrap, { opacity }]}>
        <AppText variant="quote" tone="muted" numberOfLines={2} ellipsizeMode="tail">
          {entry.text}
        </AppText>
      </Animated.View>
      <View style={[styles.rule, { backgroundColor: theme.colors.brandAccent }]} />
      <AppText variant="metadata" tone="subtle">
        Vesture — On style.
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    // Pinned height: two quote lines + rule + sign-off line, with the
    // rule's breathing room on both sides — nothing shifts on rotation.
    minHeight: QUOTE_MIN_HEIGHT + spacing.xs + RULE_HEIGHT + spacing.xs + SIGN_OFF_HEIGHT,
  },
  quoteWrap: {
    minHeight: QUOTE_MIN_HEIGHT,
    justifyContent: 'center',
  },
  rule: {
    width: 24,
    height: RULE_HEIGHT,
    marginVertical: spacing.xs,
  },
});
