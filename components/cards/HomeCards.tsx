import { Link } from 'expo-router';
import type { Href } from 'expo-router';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing, typography } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── Home's hero content ──────────────────────────────────────────────────────
//
// Split out of HomeScreen.tsx so these can be unit-tested without also
// pulling in HomeScreen's heavier surrounding machinery (static image
// requires, carousel data loading, splash-overlay sync). "Build From My
// Closet" and "Ask a Stylist" moved into the global Create sheet
// (components/create/CreateSheet.tsx) and no longer live here as separate
// promotional cards.
//
// On-image colours: the hero's text sits over the graduated legibility
// scrim (components/cards/HomeHeroScrim.tsx, Package 06 #1), so all type
// and chrome here uses the fixed `onImage*` theme tokens (same value in
// both appearances), never the theme-relative `inverseText`/`text` pair --
// those invert the wrong way in dark mode (black title on a dark photo).

/**
 * Placeholder hero content — shown when there's no plan for today and no
 * saved outfit clears the selection bar (lib/home-outfit-selection.ts).
 * Repurposes the original generic "Build around a piece" CTA, which used
 * to be the hero's ONLY content regardless of what was behind it — now it's
 * specifically the empty-state fallback rather than the default.
 */
export function HomePlaceholderHeroContent({ onPress }: { onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="button"
      accessibilityLabel="Build around a piece"
      onPress={onPress}
      containerStyle={{ flex: 1 }}
      style={{ flex: 1, justifyContent: 'flex-end', padding: spacing.lg, gap: spacing.md }}>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="metadata" style={{ color: theme.colors.onImageMutedText }}>
          Nothing planned for today
        </AppText>
        <AppText variant="editorialDisplay" style={{ color: theme.colors.onImageText }}>
          Build around a piece
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <AppText variant="secondaryBody" style={{ color: theme.colors.onImageMutedText, maxWidth: '65%' }}>
          Save a few favorite looks and I&apos;ll surface the best match for your day automatically.
        </AppText>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.onImageText,
            borderRadius: radius.pill,
            height: 48,
            justifyContent: 'center',
            width: 48,
          }}>
          <AppIcon color={theme.colors.onImageInk} name="arrow-right" size={20} />
        </View>
      </View>
    </PressableScale>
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
  contextLine,
  detailHref,
  onWearThis,
  primaryActionLabel = 'Wear this',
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
  /**
   * Package 06 (#5, #17, #16) — one honest metadata line under the title:
   * why the look is here ("Planned for today" / "From your favourites"), a
   * season-framing conflict ("Styled for spring"), and unmatched essential
   * pieces ("No closet match for 2 pieces"). Built by
   * lib/home-outfit-context.ts; omitted when empty.
   */
  contextLine?: string | null;
  /** Link into the existing tier-detail screen for garments + the stylist's reasoning (progressive disclosure) -- null for closet-only outfits, which have no detail route. */
  detailHref?: Href | null;
  onWearThis: () => void;
  /** Primary button label — "Wear this" for today/curated slides, "View outfit" for upcoming planned slides. */
  primaryActionLabel?: string;
  onSecondaryAction: () => void;
  secondaryActionLabel: string;
}) {
  const { theme } = useTheme();
  const dateWeatherRow = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start' }}>
      <AppText variant="metadata" style={{ color: theme.colors.onImageMutedText }}>{dateLabel}</AppText>
      {weatherLabel ? (
        <>
          <View style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: theme.colors.onImageBorder }} />
          <AppText variant="metadata" style={{ color: theme.colors.onImageMutedText }}>{weatherLabel}</AppText>
        </>
      ) : null}
    </View>
  );
  const titleBlock = (
    <View style={{ padding: spacing.lg, gap: spacing.xs }}>
      {weatherLabel && onWeatherPress ? (
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel={`Weather forecast: ${dateLabel}, ${weatherLabel}`}
          onPress={onWeatherPress}
          containerStyle={{ alignSelf: 'flex-start' }}
          hitSlop={14}>
          {dateWeatherRow}
        </PressableScale>
      ) : (
        dateWeatherRow
      )}
      {/* Styling commentary (whyItWorks) deliberately does not render here —
          Project Swiss, Phase 02B physical-device follow-up: Home's
          retained hierarchy is date/weather, a concise title, the image,
          and the two actions. The full reasoning stays one tap away in
          canonical Outfit Details via detailHref / the viewer's own
          detail sheet, which already receives it separately. */}
      <AppText variant="editorialDisplay" numberOfLines={2} style={{ color: theme.colors.onImageText }}>
        {title}
      </AppText>
      {contextLine ? (
        <AppText variant="metadata" numberOfLines={2} style={{ color: theme.colors.onImageMutedText }}>
          {contextLine}
        </AppText>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      {detailHref ? (
        <Link href={detailHref} asChild>
          <PressableScale
            scaleOnPress={false}
            accessibilityRole="link"
            accessibilityLabel={contextLine ? `${title}. ${contextLine}` : title}
            accessibilityHint="See garments and styling notes">
            {titleBlock}
          </PressableScale>
        </Link>
      ) : (
        titleBlock
      )}
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, flexDirection: 'row', gap: spacing.sm }}>
        <PressableScale
          onPress={onWearThis}
          accessibilityRole="button"
          containerStyle={{ flex: 1 }}
          style={{ height: 48, borderRadius: radius.sm, backgroundColor: theme.colors.onImageText, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md }}>
          <AppText numberOfLines={1} style={[typography.button, { color: theme.colors.onImageInk }]}>
            {primaryActionLabel}
          </AppText>
        </PressableScale>
        <PressableScale
          onPress={onSecondaryAction}
          accessibilityRole="button"
          containerStyle={{ flex: 1 }}
          style={{ height: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: theme.colors.onImageBorder, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md }}>
          <AppText numberOfLines={1} style={[typography.button, { color: theme.colors.onImageText }]}>
            {secondaryActionLabel}
          </AppText>
        </PressableScale>
      </View>
    </View>
  );
}
