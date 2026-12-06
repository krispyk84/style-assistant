import { PropsWithChildren } from 'react';
import { StyleProp, Text, TextProps, TextStyle } from 'react-native';

import { theme } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

type TextVariant = 'body' | 'eyebrow' | 'hero' | 'heroSmall' | 'display' | 'title' | 'sectionTitle' | 'meta' | 'link';
type TextTone = 'default' | 'muted' | 'subtle';

type AppTextProps = PropsWithChildren<{
  variant?: TextVariant;
  tone?: TextTone;
  style?: StyleProp<TextStyle>;
}> &
  Pick<TextProps, 'numberOfLines'>;

// Variant styles don't change between themes (only fonts used, no colors).
//
// Native system font ('System') carries no weight of its own the way the
// old AvenirNext-Regular/DemiBold/Didot FILES did -- every variant that
// previously got its emphasis purely from switching font FILES now needs
// an explicit `fontWeight` alongside `fontFamily: 'System'`, or it quietly
// renders at regular weight. Scale loosely follows Apple's HIG Dynamic
// Type sizes (largeTitle/title1/title2/headline/body/footnote) rather
// than the old bespoke numbers, since native-feeling type was the point
// of dropping the custom faces.
const variantStyles: Record<TextVariant, TextStyle> = {
  body: {
    fontFamily: theme.fonts.sans,
    fontWeight: '400',
    fontSize: 17,
    lineHeight: 22,
  },
  eyebrow: {
    fontFamily: theme.fonts.sansMedium,
    fontWeight: '600',
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  // Screen-level header (HIG largeTitle-ish).
  hero: {
    fontFamily: theme.fonts.serif,
    fontWeight: '700',
    fontSize: 34,
    lineHeight: 40,
  },
  heroSmall: {
    fontFamily: theme.fonts.serif,
    fontWeight: '700',
    fontSize: 28,
    lineHeight: 34,
  },
  // Card/section heading scale — pairs with an `eyebrow` label above it
  // (result card, tier detail, saved cards). Now visually close to
  // `title` since both dropped the serif face that used to distinguish
  // them; left as a separate variant rather than merged, since collapsing
  // the two is an API change touching every call site, not a visual one.
  display: {
    fontFamily: theme.fonts.serif,
    fontWeight: '600',
    fontSize: 22,
    lineHeight: 28,
  },
  title: {
    fontFamily: theme.fonts.sansMedium,
    fontWeight: '600',
    fontSize: 22,
    lineHeight: 28,
  },
  sectionTitle: {
    fontFamily: theme.fonts.sansMedium,
    fontWeight: '600',
    fontSize: 17,
    lineHeight: 22,
  },
  meta: {
    fontFamily: theme.fonts.sansMedium,
    fontWeight: '600',
    fontSize: 12,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  link: {
    fontFamily: theme.fonts.sansMedium,
    fontWeight: '500',
    fontSize: 15,
    lineHeight: 22,
    textDecorationLine: 'underline',
  },
};

export function AppText({ children, variant = 'body', tone = 'default', style, numberOfLines }: AppTextProps) {
  const { theme: t } = useTheme();
  const toneStyle: TextStyle =
    tone === 'muted' ? { color: t.colors.mutedText }
    : tone === 'subtle' ? { color: t.colors.subtleText }
    : { color: t.colors.text };

  return (
    <Text numberOfLines={numberOfLines} style={[variantStyles[variant], toneStyle, style]}>
      {children}
    </Text>
  );
}
