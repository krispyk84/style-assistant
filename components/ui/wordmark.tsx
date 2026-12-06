import { Text } from 'react-native';

import { theme } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

type WordmarkProps = {
  /** Font size in points -- every other dimension (letter-spacing) scales from this. */
  size?: number;
  /** Overrides the themed text color (e.g. white when the wordmark sits on a dark image). */
  color?: string;
};

/**
 * The `vesture.` brand wordmark (DESIGN.md's "Wordmark" section) -- a
 * typographic component, not an image asset. Crisp at any size, themes
 * correctly between light/dark via the standard `text` token, and is what
 * the splash-to-Home shrink transition (app/(app)/_layout.tsx) animates
 * directly by interpolating `size`, rather than animating an Image box's
 * width/height against a fixed-aspect-ratio asset.
 *
 * Replaces the old gold crest `logo.png` everywhere in JS (BrandSplash,
 * Home header, the shrink-transition overlay) -- that asset predates the
 * monochrome redesign and was never swapped out. The one place this
 * component can't reach is the native OS-level launch screen
 * (`app.config.ts`'s `expo-splash-screen` plugin), which requires a static
 * image file; see `assets/splash-wordmark.png` for that asset's generation.
 */
export function Wordmark({ size = 20, color }: WordmarkProps) {
  const { theme: t } = useTheme();
  return (
    <Text
      style={{
        color: color ?? t.colors.text,
        fontFamily: theme.fonts.sans,
        fontSize: size,
        fontWeight: '500',
        letterSpacing: size * 0.02,
      }}>
      vesture.
    </Text>
  );
}
