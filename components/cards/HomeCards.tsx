import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { ClosetReadinessTracker, joinWithAnd } from '@/components/closet/ClosetReadinessTracker';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { ClosetReadiness } from '@/lib/closet-readiness';
import { STYLISTS } from '@/lib/stylists';

// ── Home's two entry cards ───────────────────────────────────────────────────
//
// Split out of HomeScreen.tsx so these — the exact copy shown to users for
// Vesture's two outfit-generation flows ("Build Around a Piece" / "Build
// From My Closet") — can be unit-tested without also pulling in HomeScreen's
// heavier surrounding machinery (static image requires, carousel data
// loading, splash-overlay sync).

export function GenerateFromClosetButton({
  readiness,
  onPress,
  currentImageUrl,
  isResolved,
  accentColor,
  inverseColor,
}: {
  readiness: ClosetReadiness;
  onPress: () => void;
  currentImageUrl: string | null;
  isResolved: boolean;
  accentColor: string;
  inverseColor: string;
}) {
  const { theme } = useTheme();

  if (!readiness.ready) {
    return (
      <View
        style={{
          backgroundColor: theme.colors.subtleSurface,
          borderColor: theme.colors.border,
          borderRadius: 20,
          borderWidth: 1,
          gap: spacing.md,
          padding: spacing.lg,
        }}>
        <View style={{ gap: spacing.xs }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
            <AppIcon color={theme.colors.subtleText} name="closet" size={18} />
            <AppText tone="subtle" style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 15 }}>
              Build From My Closet needs a wider variety first
            </AppText>
          </View>
          <AppText tone="subtle" style={{ fontSize: 12, lineHeight: 17 }}>
            Unlike Build Around a Piece above — which can suggest new pieces too — this builds looks entirely from what&apos;s already in
            your closet, so it needs enough to mix and match. You&apos;re missing {joinWithAnd(readiness.missing)}.
          </AppText>
        </View>
        <ClosetReadinessTracker progress={readiness.progress} />
      </View>
    );
  }

  // Mirrors the "Build Around a Piece" hero card above — same size, same dark
  // base + gradient-over-photo treatment, same carousel behavior (shuffled
  // order, prefetch-then-swap, CAROUSEL_INTERVAL_MS cadence) — just sourced
  // from closet item photos instead of saved-outfit sketches.
  return (
    <Pressable onPress={onPress} style={{ borderRadius: 24, overflow: 'hidden' }}>
      <View style={{ minHeight: 320 }}>
        <View style={[StyleSheet.absoluteFillObject, { backgroundColor: theme.colors.text }]} />

        {isResolved && currentImageUrl ? (
          <Image
            contentFit="cover"
            source={{ uri: currentImageUrl }}
            style={StyleSheet.absoluteFillObject}
            transition={600}
          />
        ) : null}

        <View style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.42)' }]} />

        <View
          style={{
            flex: 1,
            justifyContent: 'flex-end',
            minHeight: 320,
            padding: spacing.lg,
            gap: spacing.md,
          }}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="eyebrow" style={{ color: 'rgba(255,255,255,0.7)', letterSpacing: 2 }}>
              From your wardrobe
            </AppText>
            <AppText variant="hero" style={{ color: inverseColor }}>
              Build From{'\n'}My Closet
            </AppText>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <AppText style={{ color: 'rgba(255,255,255,0.72)', fontSize: 14, lineHeight: 20, maxWidth: '65%' }}>
              Create complete looks entirely from pieces you already own.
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
        </View>
      </View>
    </Pressable>
  );
}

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
  badgeLabel,
  title,
  subtitle,
  onWearThis,
  onSecondaryAction,
  secondaryActionLabel,
}: {
  /** Today's date, e.g. "Monday, December 7" -- minimal date/occasion typography per DESIGN.md's Home screen brief. */
  dateLabel: string;
  badgeLabel: string;
  title: string;
  subtitle: string;
  onWearThis: () => void;
  onSecondaryAction: () => void;
  secondaryActionLabel: string;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <View style={{ padding: spacing.lg, gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <AppText style={{ color: 'rgba(255,255,255,0.72)', fontSize: 13 }}>{dateLabel}</AppText>
          <View style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: 'rgba(255,255,255,0.5)' }} />
          <AppText style={{ color: 'rgba(255,255,255,0.72)', fontSize: 13 }}>{badgeLabel}</AppText>
        </View>
        <AppText variant="hero" numberOfLines={2} style={{ color: theme.colors.inverseText }}>
          {title}
        </AppText>
        <AppText numberOfLines={2} style={{ color: 'rgba(255,255,255,0.82)', fontSize: 14, lineHeight: 19 }}>
          {subtitle}
        </AppText>
      </View>
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, flexDirection: 'row', gap: spacing.sm }}>
        <Pressable
          onPress={onWearThis}
          style={{ flex: 1, height: 48, borderRadius: 999, backgroundColor: theme.colors.inverseText, alignItems: 'center', justifyContent: 'center' }}>
          <AppText style={{ color: theme.colors.text, fontSize: 15, fontFamily: theme.fonts.sansMedium, fontWeight: '600' }}>
            Wear this
          </AppText>
        </Pressable>
        <Pressable
          onPress={onSecondaryAction}
          style={{ flex: 1, height: 48, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center' }}>
          <AppText numberOfLines={1} style={{ color: theme.colors.inverseText, fontSize: 14, fontFamily: theme.fonts.sansMedium, fontWeight: '600' }}>
            {secondaryActionLabel}
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * "Ask a Stylist" — the separate, conversational way to build an outfit.
 * A distinct third entry point, not a variant of the two hero cards above:
 * compact rather than full-bleed, using the two stylist portraits (the same
 * imagery/data already used by the Second Opinion feature — no new artwork)
 * as its visual identity instead of a photo carousel.
 */
export function AskStylistCard({ onPress }: { onPress: () => void }) {
  const { theme } = useTheme();
  const [vittorio, alessandra] = STYLISTS;

  return (
    <Pressable
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor: theme.colors.card,
        borderColor: theme.colors.border,
        borderRadius: 24,
        borderWidth: 1,
        flexDirection: 'row',
        gap: spacing.md,
        padding: spacing.md,
      }}>
      <View style={{ flexDirection: 'row' }}>
        {vittorio ? (
          <View
            style={{
              backgroundColor: theme.colors.background,
              borderColor: theme.colors.border,
              borderRadius: 28,
              borderWidth: 2,
              height: 56,
              overflow: 'hidden',
              width: 56,
            }}>
            <Image contentFit="cover" contentPosition="top" source={vittorio.image} style={{ height: '100%', width: '100%' }} />
          </View>
        ) : null}
        {alessandra ? (
          <View
            style={{
              backgroundColor: theme.colors.background,
              borderColor: theme.colors.border,
              borderRadius: 28,
              borderWidth: 2,
              height: 56,
              marginLeft: -20,
              overflow: 'hidden',
              width: 56,
            }}>
            <Image contentFit="cover" contentPosition="top" source={alessandra.image} style={{ height: '100%', width: '100%' }} />
          </View>
        ) : null}
      </View>

      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="sectionTitle">Ask a Stylist</AppText>
        <AppText tone="muted" style={{ fontSize: 13, lineHeight: 18 }}>
          Describe what you need and let Vittorio or Alessandra build the look.
        </AppText>
      </View>

      <AppIcon color={theme.colors.subtleText} name="chevron-right" size={18} />
    </Pressable>
  );
}
