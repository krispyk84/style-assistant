import { PropsWithChildren } from 'react';
import { StyleProp, Text, TextProps, TextStyle } from 'react-native';

import { fontFamilies } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// Vesture's centralized typography system (DESIGN.md's Typography
// section) -- every custom text surface in the app renders through one of
// these roles rather than ad hoc fontFamily/fontSize/lineHeight at the
// call site. Values are Switzer-specific starting points from the design
// brief, refined against Switzer's real metrics on-device; a role's
// numbers change here, in one place, not at 100 call sites.
type TextVariant =
  | 'editorialDisplay'
  | 'pageTitle'
  | 'sectionHeading'
  | 'subheading'
  | 'itemTitle'
  | 'body'
  | 'secondaryBody'
  | 'metadata'
  | 'link'
  | 'eyebrow'
  // Legacy aliases, kept so the ~90 existing call sites across the app
  // keep compiling and rendering correctly without a mechanical rename --
  // new code should prefer the semantic names above.
  | 'hero'
  | 'heroSmall'
  | 'display'
  | 'title'
  | 'sectionTitle'
  | 'meta';

type TextTone = 'default' | 'muted' | 'subtle';

type AppTextProps = PropsWithChildren<{
  variant?: TextVariant;
  tone?: TextTone;
  style?: StyleProp<TextStyle>;
}> &
  Pick<TextProps, 'numberOfLines'>;

// Font weight is never carried by `fontWeight` on top of these -- each
// role points at the exact Switzer static file for its weight (synthetic
// bolding/italicizing a custom font is unreliable and explicitly avoided
// per DESIGN.md). Letter-spacing is reserved for the two largest roles
// (a subtle tightening at display scale, the opposite of the old
// uppercase+tracked "dashboard" eyebrow look) and the one deliberately
// restricted eyebrow exception -- never applied to ordinary body text,
// buttons, or navigation labels.
const roleStyles: Record<
  | 'editorialDisplay' | 'pageTitle' | 'sectionHeading' | 'subheading' | 'itemTitle'
  | 'body' | 'secondaryBody' | 'metadata' | 'link' | 'eyebrow',
  TextStyle
> = {
  // Home's outfit title, a screen-level editorial statement. Light weight
  // at this size is Switzer's own suggestion for "large editorial
  // headings" -- confident through scale and restraint, not boldness.
  editorialDisplay: {
    fontFamily: fontFamilies.light,
    fontSize: 40,
    lineHeight: 44,
    letterSpacing: -0.4,
  },
  // Secondary screen header (Settings, Your Week, ...).
  pageTitle: {
    fontFamily: fontFamilies.medium,
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -0.3,
  },
  // Card/section heading -- pairs with an `eyebrow` label above it where
  // a genuine category tag is warranted.
  sectionHeading: {
    fontFamily: fontFamilies.medium,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.2,
  },
  // Between a section heading and an item title -- available for screens
  // that need a third tier (e.g. a modal's own heading inside a larger
  // screen); not every screen needs to use it.
  subheading: {
    fontFamily: fontFamilies.medium,
    fontSize: 20,
    lineHeight: 26,
  },
  // A single item's name -- a garment, an outfit, a saved look, a
  // sub-section label within a screen.
  itemTitle: {
    fontFamily: fontFamilies.medium,
    fontSize: 17,
    lineHeight: 22,
  },
  // Default reading text.
  body: {
    fontFamily: fontFamilies.regular,
    fontSize: 16,
    lineHeight: 23,
  },
  // Supporting copy -- hints, descriptions, secondary rows.
  secondaryBody: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  // Small factual text -- counts, timestamps, fine print. Plain, not an
  // uppercase caption -- see `eyebrow` for the one role that still is.
  metadata: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  link: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 22,
    textDecorationLine: 'underline',
  },
  // The one deliberate uppercase exception (DESIGN.md's "Uppercase
  // discipline") -- a genuine category/taxonomy tag directly beside its
  // subject, never a standalone section header.
  eyebrow: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
};

// Legacy name -> current role, so old call sites render the new values
// without an app-wide prop rename.
const legacyAliases: Record<'hero' | 'heroSmall' | 'display' | 'title' | 'sectionTitle' | 'meta', keyof typeof roleStyles> = {
  hero: 'editorialDisplay',
  heroSmall: 'pageTitle',
  display: 'sectionHeading',
  title: 'sectionHeading',
  sectionTitle: 'itemTitle',
  meta: 'metadata',
};

function resolveRole(variant: TextVariant): keyof typeof roleStyles {
  return variant in legacyAliases ? legacyAliases[variant as keyof typeof legacyAliases] : (variant as keyof typeof roleStyles);
}

export function AppText({ children, variant = 'body', tone = 'default', style, numberOfLines }: AppTextProps) {
  const { theme: t } = useTheme();
  const toneStyle: TextStyle =
    tone === 'muted' ? { color: t.colors.mutedText }
    : tone === 'subtle' ? { color: t.colors.subtleText }
    : { color: t.colors.text };

  return (
    <Text numberOfLines={numberOfLines} style={[roleStyles[resolveRole(variant)], toneStyle, style]}>
      {children}
    </Text>
  );
}
