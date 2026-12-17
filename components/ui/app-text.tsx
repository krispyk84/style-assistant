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
//
// Semantic role vocabulary (Phase 02A) -> the variant that implements it.
// These are documentation names, not extra variants -- most already existed
// under a repo-specific name, and only `label` and `numeric` are new:
//   Display    -> editorialDisplay
//   Heading    -> pageTitle (screen) / sectionHeading (section) / subheading
//   Title      -> itemTitle (an outfit/garment/look name)
//   Body       -> body
//   Supporting -> secondaryBody
//   Metadata   -> metadata (brand/category/dates/attributes; eyebrow for a
//                 restricted uppercase category tag)
//   Label      -> label (inputs/controls); typography.button for buttons,
//                 typography.navigation for tab labels
//   Numeric    -> numeric (calendar dates, measurements, scores in a row)
//   Quote      -> quote (Sartorial Wit quotations — Switzer Italic, see
//                 DESIGN.md's "Sartorial Wit" subsection; the one role
//                 that uses the italic file)
//   Caption    -> caption (dense 2-3-column grid captions under a
//                 thumbnail; added in the 02B Closet gallery pilot --
//                 see DESIGN.md's Typography section)
// NB: the legacy aliases `display` and `title` do NOT mean Display/Title --
// both resolve to sectionHeading (see legacyAliases below).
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
  | 'label'
  | 'numeric'
  | 'caption'
  | 'quote'
  | 'eyebrow'
  // Legacy aliases, kept so the existing call sites across the app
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
  /**
   * Accessibility role for the text itself (e.g. 'header' for a section
   * heading). Most text needs none -- the role belongs on the control
   * around it -- but a heading that IS the label for a section takes it
   * directly instead of forcing a wrapping View to carry it.
   */
  accessibilityRole?: TextProps['accessibilityRole'];
  /**
   * Caps Dynamic Type scaling for dense captions (e.g. a 3-column grid
   * caption that truncates into nothing at accessibility sizes). Only
   * set where the layout genuinely cannot grow -- never as a way to
   * dodge a real Dynamic Type reflow.
   */
  maxFontSizeMultiplier?: TextProps['maxFontSizeMultiplier'];
  ellipsizeMode?: TextProps['ellipsizeMode'];
  accessible?: TextProps['accessible'];
  testID?: TextProps['testID'];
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
  | 'body' | 'secondaryBody' | 'metadata' | 'link' | 'label' | 'numeric' | 'caption' | 'quote' | 'eyebrow',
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
  // a genuine category tag is warranted. Also an outfit/look's own
  // editorial title wherever it's the screen's main subject (Outfit
  // Details, Looks detail) -- Round 3 visual-regression pass: 24pt read as
  // merely adequate rather than confident for that role; nudged toward
  // the middle of the "editorial titles" target range (24-28pt).
  sectionHeading: {
    fontFamily: fontFamilies.medium,
    fontSize: 26,
    lineHeight: 32,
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
  // Supporting copy -- hints, descriptions, secondary rows, PropertyRow's
  // label/value text. Round 3: nudged into the "body and property rows"
  // target range (15-16pt) -- 14pt read thin for wardrobe detail rows and
  // Settings copy that's genuinely load-bearing, not decorative.
  secondaryBody: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 21,
  },
  // Small factual text -- counts, timestamps, fine print. Plain, not an
  // uppercase caption -- see `eyebrow` for the one role that still is.
  // Round 3 visual-regression pass: this was the single most common
  // complaint ("excessively small, muted supporting typography") --
  // Home's date/weather/status line, Week's weather/tier line, and
  // similar supporting rows all render through this role. Bumped into the
  // "supporting metadata" target range (13-14pt); Round 2 already fixed
  // its CONTRAST (tone="muted" reclassification + a darker mutedText
  // token) but left the size untouched -- this pass addresses size too,
  // per the explicit instruction not to treat a color-only fix as done.
  metadata: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 18,
  },
  link: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 22,
    textDecorationLine: 'underline',
  },
  // A control's own text -- a chip/segment/option label, an input's field
  // label, a compact text action inside a row or panel. 13pt is the single
  // most common raw size in the app (~170 literals, nearly all control
  // labels), which is why it earns a role rather than being forced to 12 or
  // 14. Selection controls keep this one role for both states and signal
  // "selected" with fill/border/colour, not a weight swap. Full-size button
  // labels use `typography.button` (15/20) instead.
  // Round 3: nudged alongside `metadata` (both are "supporting" tier text)
  // so a control label never reads smaller than the passive metadata next
  // to it.
  label: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 19,
  },
  // A number that is the content itself -- a calendar date numeral, a
  // measurement, a score in a row. Switzer's default figures are already
  // tabular (every digit is 576 units wide; the font has no `tnum`
  // feature), so columns of these align without a fontVariant. A headline
  // score that needs DESIGN.md's reserved Semibold emphasis names
  // `fontFamilies.semibold` explicitly -- it is not this role.
  numeric: {
    fontFamily: fontFamilies.medium,
    fontSize: 22,
    lineHeight: 26,
  },
  // A dense 2-3-column grid caption under a thumbnail (a garment tile's
  // name, and its brand line in `tone="muted"` -- one role, not a family
  // of sizes: the brand does not earn a second, smaller role). Added in
  // the 02B Closet gallery pilot, which was where the deferred `caption`
  // decision landed (DESIGN.md's Typography section). 11/14 keeps the
  // ~1.27 size/line-height ratio of `metadata` (12/16) and `label`
  // (13/18). Medium, because a caption at this size in Regular reads
  // washed out against its thumbnail. Never a standalone section header.
  // Merge note (02B, Dec 7): the Outfit Details pilot defined its own
  // `caption` at 11/14 Regular for the GarmentTile provenance/anchor
  // lines and the fragrance reason line; the merge keeps this single
  // Medium definition for both pilots' uses — one role, one definition.
  // Those lines now render Medium; their distinction stays the colour
  // (e.g. the anchor caption's `brandAccent`), not the weight.
  // Round 3: nudged into the "dense gallery captions" target range
  // (12-13pt) -- kept at the low end deliberately (not 13) since this
  // role also serves the 4-column Closet grid, the densest real layout
  // in the app; numberOfLines/maxFontSizeMultiplier caps at the call
  // sites are unchanged and still do the real truncation work.
  caption: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 15,
  },
  // A Sartorial Wit quotation (DESIGN.md's "Sartorial Wit" subsection) —
  // the one role that uses the real Switzer Italic file (never a
  // synthesized fontStyle override). 14/20: secondaryBody's metrics in
  // italic, so a two-line quotation is 40 pt tall and the pinned
  // container in components/ui/sartorial-wit.tsx can size against it.
  quote: {
    fontFamily: fontFamilies.italic,
    fontSize: 14,
    lineHeight: 20,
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

// For a text surface that can't be an AppText -- a native `TextInput`'s own
// typed text -- so it still takes its numbers from this one table instead
// of restating fontFamily/fontSize/lineHeight locally. Colour is the
// caller's (no tone is applied).
export function textRoleStyle(variant: TextVariant): TextStyle {
  return roleStyles[resolveRole(variant)];
}

export type { TextVariant };

export function AppText({
  children,
  variant = 'body',
  tone = 'default',
  style,
  numberOfLines,
  accessibilityRole,
  maxFontSizeMultiplier,
  ellipsizeMode,
  accessible,
  testID,
}: AppTextProps) {
  const { theme: t } = useTheme();
  const toneStyle: TextStyle =
    tone === 'muted' ? { color: t.colors.mutedText }
    : tone === 'subtle' ? { color: t.colors.subtleText }
    : { color: t.colors.text };

  return (
    <Text
      numberOfLines={numberOfLines}
      accessibilityRole={accessibilityRole}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      ellipsizeMode={ellipsizeMode}
      accessible={accessible}
      testID={testID}
      style={[roleStyles[resolveRole(variant)], toneStyle, style]}>
      {children}
    </Text>
  );
}
