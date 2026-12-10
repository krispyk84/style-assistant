import { Animated, StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { SartorialWitEntry } from '@/lib/sartorial-wit';

import { AppText } from './app-text';

/**
 * Sartorial Wit — presentational only (DESIGN.md's "Sartorial Wit"
 * subsection). Renders one quotation in the italic `quote` role, closed
 * by a short vermilion rule. No timer, no data, no network: the hook
 * (`hooks/use-sartorial-wit.ts`) owns rotation and drives `opacity`;
 * this component only applies it. There is no sign-off line — the rule
 * is the closing accent.
 *
 * Decorative by design: the wrapper is aria-hidden
 * (`accessible={false}`, `accessibilityElementsHidden` on iOS,
 * `importantForAccessibility="no-hide-descendants"` on Android), never
 * focusable, and never announced on rotation. The operational status
 * line above it stays the accessible content.
 *
 * Layout stability: the container has a pinned `minHeight` sized for
 * two lines at the `quote` role (14/20 → 40 pt) plus the vermilion
 * hairline rule and its breathing room, so nothing above or below the
 * quotation moves when it changes. The quotation itself is capped at
 * two lines with tail ellipsis — every library entry is ≤ 140
 * characters, so nothing wraps to a third line.
 *
 * The short vermilion hairline below the quotation is the only
 * vermilion in the block (and the only accent besides the loader's own
 * Orbit dot). Everything else is theme tokens, so dark mode works.
 */

// Two lines at the `quote` role's 20 pt line height.
const QUOTE_MIN_HEIGHT = 40;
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    // Pinned height: two quote lines + the rule and its breathing room
    // on both sides — nothing shifts on rotation.
    minHeight: QUOTE_MIN_HEIGHT + spacing.xs + RULE_HEIGHT + spacing.xs,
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
