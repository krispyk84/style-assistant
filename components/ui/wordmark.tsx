import { Text } from 'react-native';

import { fontFamilies } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

type WordmarkProps = {
  /** Font size in points -- every other dimension (letter-spacing) scales from this. */
  size?: number;
  /** Overrides the themed text color (e.g. white when the wordmark sits on a dark image). */
  color?: string;
  /** Overrides the period's color -- for the rare case the wordmark sits somewhere Swiss Vermilion would clash (e.g. directly on a vermilion-tinted surface). Defaults to the theme's brandAccent. */
  periodColor?: string;
};

/**
 * The `vesture.` brand wordmark (DESIGN.md's "Wordmark" section) -- a
 * typographic component, not an image asset, set in Switzer Medium (tried
 * against Regular and Semibold; Medium reads as confident without tipping
 * into heavy). Crisp at any size, themes correctly between light/dark via
 * the standard `text` token, and is what the splash-to-Home shrink
 * transition (app/(app)/_layout.tsx) animates directly by interpolating
 * `size`, rather than animating an Image box's width/height against a
 * fixed-aspect-ratio asset.
 *
 * The final period renders in Swiss Vermilion (`theme.colors.brandAccent`)
 * -- Vesture's one signature color (DESIGN.md's "Signature accent color"
 * section), applied here and nowhere else by default. Kerning/baseline
 * stay natural: the period is a nested `Text` run inheriting the parent's
 * font/size, not a separately positioned or enlarged element, so it reads
 * as one continuous word with a colored punctuation mark, not a logo
 * device bolted onto the end.
 *
 * Replaces the old gold crest `logo.png` everywhere in JS (BrandSplash,
 * Home header, the shrink-transition overlay) -- that asset predates the
 * monochrome redesign and was never swapped out. The one place this
 * component can't reach is the native OS-level launch screen
 * (`app.config.ts`'s `expo-splash-screen` plugin), which requires a static
 * image file; see `assets/splash-wordmark.png` for that asset's generation
 * (also updated to Switzer Medium + a vermilion period for this change).
 */
export function Wordmark({ size = 20, color, periodColor }: WordmarkProps) {
  const { theme: t } = useTheme();
  return (
    <Text
      style={{
        color: color ?? t.colors.text,
        fontFamily: fontFamilies.medium,
        fontSize: size,
        letterSpacing: size * 0.02,
      }}>
      vesture
      <Text style={{ color: periodColor ?? t.colors.brandAccent }}>.</Text>
    </Text>
  );
}
