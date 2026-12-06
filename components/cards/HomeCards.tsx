import { Link } from 'expo-router';
import type { Href } from 'expo-router';
import { Pressable, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── Home's hero content ──────────────────────────────────────────────────────
//
// Split out of HomeScreen.tsx so these can be unit-tested without also
// pulling in HomeScreen's heavier surrounding machinery (static image
// requires, carousel data loading, splash-overlay sync). "Build From My
// Closet" and "Ask a Stylist" moved into the global Create sheet
// (components/create/CreateSheet.tsx) and no longer live here as separate
// promotional cards.

/**
 * Placeholder hero content — shown when there's no plan for today and no
 * saved outfit clears the selection bar (lib/home-outfit-selection.ts).
 * Repurposes the original generic "Build Around a Piece" CTA, which used
 * to be the hero's ONLY content regardless of what was behind it — now it's
 * specifically the empty-state fallback rather than the default.
 */
export function HomePlaceholderHeroContent({ onPress, accentColor, inverseColor }: { onPress: () => void; accentColor: string; inverseColor: string }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1, justifyContent: 'flex-end', padding: spacing.lg, gap: spacing.md }}>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="eyebrow" style={{ color: 'rgba(255,255,255,0.7)', letterSpacing: 2 }}>
          Nothing planned for today
        </AppText>
        <AppText variant="hero" style={{ color: inverseColor }}>
          Build Around{'\n'}a Piece
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <AppText style={{ color: 'rgba(255,255,255,0.72)', fontSize: 14, lineHeight: 20, maxWidth: '65%' }}>
          Save a few favorite looks and I&apos;ll surface the best match for your day automatically.
        </AppText>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: accentColor,
            borderRadius: 999,
            height: 48,
            justifyContent: 'center',
            width: 48,
          }}>
          <AppIcon color={inverseColor} name="arrow-right" size={20} />
        </View>
      </View>
    </Pressable>
  );
}

/**
 * Outfit-specific hero content — the "planned" and "carousel" states from
 * lib/home-outfit-selection.ts. Unlike the old HeroCardContent (generic
 * marketing copy regardless of what image was behind it), this shows the
 * actual selected outfit's title/reasoning, per DESIGN.md's Home screen brief.
 */
export function HomeOutfitHeroContent({
  dateLabel,
  weatherLabel,
  onWeatherPress,
  title,
  subtitle,
  detailHref,
  onWearThis,
  onSecondaryAction,
  secondaryActionLabel,
}: {
  /** Today's date, e.g. "Monday, December 7" -- minimal date/occasion typography per DESIGN.md's Home screen brief. */
  dateLabel: string;
  /** e.g. "3°C · Partly cloudy" -- omitted when weather hasn't resolved. */
  weatherLabel?: string | null;
  /** Opens the full forecast -- only meaningful when weatherLabel is present. */
  onWeatherPress?: () => void;
  title: string;
  subtitle: string;
  /** Link into the existing tier-detail screen for garments + the stylist's reasoning (progressive disclosure) -- null for closet-only outfits, which have no detail route. */
  detailHref?: Href | null;
  onWearThis: () => void;
  onSecondaryAction: () => void;
  secondaryActionLabel: string;
}) {
  const { theme } = useTheme();
  const titleBlock = (
    <View style={{ padding: spacing.lg, gap: spacing.xs }}>
      <Pressable
        disabled={!weatherLabel || !onWeatherPress}
        onPress={onWeatherPress}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start' }}>
        <AppText style={{ color: 'rgba(255,255,255,0.72)', fontSize: 13 }}>{dateLabel}</AppText>
        {weatherLabel ? (
          <>
            <View style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: 'rgba(255,255,255,0.5)' }} />
            <AppText style={{ color: 'rgba(255,255,255,0.72)', fontSize: 13 }}>{weatherLabel}</AppText>
          </>
        ) : null}
      </Pressable>
      <AppText variant="hero" numberOfLines={2} style={{ color: theme.colors.inverseText }}>
        {title}
      </AppText>
      <AppText numberOfLines={2} style={{ color: 'rgba(255,255,255,0.82)', fontSize: 14, lineHeight: 19 }}>
        {subtitle}
      </AppText>
    </View>
  );

  return (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      {detailHref ? (
        <Link href={detailHref} asChild>
          <Pressable accessibilityLabel="See garments and styling notes">{titleBlock}</Pressable>
        </Link>
      ) : (
        titleBlock
      )}
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, flexDirection: 'row', gap: spacing.sm }}>
        <PressableScale
          onPress={onWearThis}
          style={{ flex: 1, height: 48, borderRadius: 999, backgroundColor: theme.colors.inverseText, alignItems: 'center', justifyContent: 'center' }}>
          <AppText style={{ color: theme.colors.text, fontSize: 15, fontFamily: theme.fonts.sansMedium, fontWeight: '600' }}>
            Wear this
          </AppText>
        </PressableScale>
        <PressableScale
          onPress={onSecondaryAction}
          style={{ flex: 1, height: 48, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center' }}>
          <AppText numberOfLines={1} style={{ color: theme.colors.inverseText, fontSize: 14, fontFamily: theme.fonts.sansMedium, fontWeight: '600' }}>
            {secondaryActionLabel}
          </AppText>
        </PressableScale>
      </View>
    </View>
  );
}
