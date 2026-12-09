import { Image } from 'expo-image';
import { useMemo } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { RemoteImagePanel, SKETCH_ASPECT_RATIO } from '@/components/ui/remote-image-panel';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { buildAuthenticatedImageSource } from '@/lib/api/authenticated-image-source';
import { createShuffledDeck, nextEntry } from '@/lib/sartorial-wit';
import { motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// Image crossfade duration when a sketch finishes and the real illustration
// replaces the loading composition -- DESIGN.md's "Motion, Loading &
// Progress" section calls for ~200-350ms; the `motion.duration.crossfade`
// token (220ms) is the chosen value.
const IMAGE_CROSSFADE_MS = motion.duration.crossfade;

// This component's own `resizeMode` prop predates its move to expo-image
// and still allows RN Image's 'stretch' value; expo-image's contentFit has
// no such value (its equivalent is 'fill') -- map rather than change the
// prop's public type, since every existing caller already passes a RN-style value.
function toContentFit(resizeMode: 'cover' | 'contain' | 'stretch' | 'center'): 'cover' | 'contain' | 'fill' | 'none' {
  if (resizeMode === 'stretch') return 'fill';
  if (resizeMode === 'center') return 'none';
  return resizeMode;
}

export type GeneratedSketchStatus =
  | 'ready'
  | 'pending'
  | 'loading'
  | 'failed'
  | 'not_started'
  | null
  | undefined;

type GeneratedSketchPanelProps = {
  status?: GeneratedSketchStatus;
  imageUrl?: string | null;
  mode?: 'large' | 'compact';
  minHeight?: number;
  unavailableMinHeight?: number;
  aspectRatio?: number;
  /** 0 for edge-to-edge hero placements (e.g. the result card) whose outer container already rounds/clips. Defaults to the existing boxed look everywhere else. */
  borderRadius?: number;  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  pendingTitle?: string;
  pendingMessage?: string;
  fallbackTitle?: string;
  fallbackMessage?: string;
  /** Set only for status === 'failed' -- the real underlying failure reason, appended to fallbackMessage so a diagnosable cause isn't hidden behind the generic copy. */
  failedDetail?: string | null;
  idleLabel?: string;
  failedLabel?: string;
  actionLabel?: string;
  failedActionLabel?: string;
  isRegenerating?: boolean;
  regeneratingLabel?: string;
  onAction?: () => void;
  /** Opens the Immersive Outfit Viewer (components/ui/immersive-outfit-viewer.tsx) for this illustration — per DESIGN.md's "Immersive Outfit Viewer" section. Only ever wraps the ready-image state; every other status renders exactly as before. Safe to use even when this panel is itself nested inside another Pressable/Link (the wrapping control always stops touch propagation). */
  onPressImage?: () => void;
  imageAccessibilityLabel?: string;
};

export function GeneratedSketchPanel({
  status,
  imageUrl,
  mode = 'large',
  minHeight = 400,
  unavailableMinHeight = 180,
  aspectRatio = SKETCH_ASPECT_RATIO,
  // radius.lg (16) -- the old 22 was off-scale. A cross-surface visual
  // change for every large-mode caller that doesn't pass an explicit
  // radius (WeekDayCard, ClosetWeekDayCard, trip-day-card): worth a
  // native eyeball before it ships (02C).
  borderRadius = radius.lg,
  resizeMode = 'contain',
  pendingTitle = 'Visualizing your outfit.',
  pendingMessage = 'This illustration will appear automatically when it is ready.',
  fallbackTitle = 'Sketch unavailable',
  fallbackMessage = 'The outfit details are still usable even when the illustration is unavailable.',
  idleLabel = 'No sketch yet',
  failedLabel = 'Sketch failed. Try again.',
  actionLabel = 'Generate sketch',
  failedActionLabel = 'Retry sketch',
  failedDetail = null,
  isRegenerating = false,
  regeneratingLabel = 'Finding a new outfit.',
  onAction,
  onPressImage,
  imageAccessibilityLabel,
}: GeneratedSketchPanelProps) {
  const { theme } = useTheme();
  const hasImage = status === 'ready' && Boolean(imageUrl);

  // One STATIC Sartorial Wit quotation, drawn once per mount from the
  // pure library — no hook, no timer, never changes while this panel
  // is on screen. Rotation lives only in the full-screen
  // GenerationLoader, so any number of pending panels can coexist with
  // it without a second rotator (DESIGN.md's "Sartorial Wit"
  // subsection: exactly one rotating instance in the app).
  const staticWitEntry = useMemo(() => nextEntry(createShuffledDeck()).entry, []);

  if (mode === 'compact') {
    if (hasImage) {
      const image = (
        <Image
          // Phase 01B: backend-hosted sketch URLs require auth — the helper
          // attaches the session Bearer <redacted> only for our own API URLs.
          source={buildAuthenticatedImageSource(imageUrl!)}
          style={{ aspectRatio, width: '100%' }}
          contentFit={toContentFit(resizeMode)}
          transition={IMAGE_CROSSFADE_MS}
          accessibilityLabel={imageAccessibilityLabel}
        />
      );
      if (onPressImage) {
        return (
          <PressableScale
            accessibilityRole="imagebutton"
            accessibilityLabel={imageAccessibilityLabel ?? 'View outfit illustration full screen'}
            onPress={(e) => {
              e.stopPropagation();
              onPressImage();
            }}
            style={{ width: '100%' }}>
            {image}
          </PressableScale>
        );
      }
      return image;
    }

    // Every non-ready state below renders at the SAME aspectRatio as the
    // eventual image (not a small fixed strip) — otherwise the card visibly
    // pops from a short placeholder to full sketch height the moment the
    // image arrives, which reads as a layout jump/glitch rather than a
    // smooth image reveal inside a card that was already the right size.
    if (isRegenerating) {
      return (
        <View
          style={{
            alignItems: 'center',
            aspectRatio,
            backgroundColor: theme.colors.subtleSurface,
            gap: spacing.sm,
            justifyContent: 'center',
            paddingHorizontal: spacing.lg,
            width: '100%',
          }}>
          <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>
            {regeneratingLabel}
          </AppText>
          <VestureOrbit size="small" />
        </View>
      );
    }

    if (status === 'loading' || status === 'pending') {
      return (
        <View
          style={{
            alignItems: 'center',
            aspectRatio,
            backgroundColor: theme.colors.subtleSurface,
            gap: spacing.sm,
            justifyContent: 'center',
            width: '100%',
          }}>
          <VestureOrbit size="small" />
        </View>
      );
    }

    return (
      <View
        style={{
          alignItems: 'center',
          aspectRatio,
          backgroundColor: theme.colors.subtleSurface,
          gap: spacing.sm,
          justifyContent: 'center',
          paddingHorizontal: spacing.lg,
          width: '100%',
        }}>
        <AppIcon name="sparkles" color={theme.colors.subtleText} size={22} />
        <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>
          {status === 'failed' ? failedLabel : idleLabel}
        </AppText>
        {onAction ? (
          <PressableScale
            scaleOnPress={false}
            onPress={onAction}
            accessibilityRole="button"
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.text,
              borderRadius: radius.sm,
              justifyContent: 'center',
              minHeight: 44,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs,
            }}>
            <AppText variant="label" style={{ color: theme.colors.inverseText }}>
              {status === 'failed' ? failedActionLabel : actionLabel}
            </AppText>
          </PressableScale>
        ) : null}
      </View>
    );
  }

  if (hasImage) {
    return (
      <RemoteImagePanel
        uri={imageUrl}
        aspectRatio={aspectRatio}
        minHeight={minHeight}
        resizeMode={resizeMode}
        borderRadius={borderRadius}
        fallbackTitle={fallbackTitle}
        fallbackMessage="The illustration could not be displayed on this device."
        onPressImage={onPressImage}
        imageAccessibilityLabel={imageAccessibilityLabel}
      />
    );
  }

  // Pending/fallback states still get a visible border when boxed (borderRadius > 0);
  // an edge-to-edge hero placement (borderRadius=0) omits it since the outer container already frames it.
  const boxed = borderRadius > 0;

  // The large-mode pending/loading composition -- DESIGN.md's "Outfit
  // generation experience" section: preserve the eventual image's canvas
  // (same minHeight/border/radius the ready image will occupy, so there's
  // no layout shift when it arrives), a Large Orbit, a concise heading,
  // optional supporting text. No enclosing extra card beyond the canvas
  // itself.
  if (status === 'pending' || status === 'loading' || !status) {
    return (
      <View
        style={{
          alignItems: 'center',
          backgroundColor: theme.colors.card,
          borderColor: boxed ? theme.colors.border : undefined,
          borderRadius,
          borderWidth: boxed ? 1 : 0,
          justifyContent: 'center',
          minHeight,
          padding: spacing.lg,
          gap: spacing.lg,
        }}>
        <VestureOrbit size="large" />
        <View style={{ gap: spacing.xs }}>
          <AppText variant="itemTitle" style={{ textAlign: 'center' }}>
            {pendingTitle}
          </AppText>
          <AppText tone="muted" style={{ textAlign: 'center' }}>
            {pendingMessage}
          </AppText>
        </View>
        <AppText
          accessible={false}
          variant="quote"
          tone="muted"
          numberOfLines={2}
          ellipsizeMode="tail"
          style={{ textAlign: 'center' }}>
          {staticWitEntry.text}
        </AppText>
      </View>
    );
  }

  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: theme.colors.card,
        borderColor: boxed ? theme.colors.border : undefined,
        borderRadius,
        borderWidth: boxed ? 1 : 0,
        justifyContent: 'center',
        minHeight: unavailableMinHeight,
        padding: spacing.lg,
        gap: spacing.sm,
      }}>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="itemTitle" style={{ textAlign: 'center' }}>
          {fallbackTitle}
        </AppText>
        <AppText tone="muted" style={{ textAlign: 'center' }}>
          {fallbackMessage}
        </AppText>
        {status === 'failed' && failedDetail ? (
          <AppText variant="metadata" tone="subtle" style={{ textAlign: 'center' }}>
            {failedDetail}
          </AppText>
        ) : null}
      </View>
      {/* Large-mode failed state, opt-in retry — the same button compact
          mode already renders for a failed sketch, so a failed
          illustration on a results screen offers "Retry sketch" without
          a second affordance elsewhere. Only renders when the caller
          passes onAction (today: the tiered results screens); every
          other large-mode caller is unaffected. */}
      {status === 'failed' && onAction ? (
        <PressableScale
          scaleOnPress={false}
          onPress={onAction}
          accessibilityRole="button"
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.text,
            borderRadius: radius.sm,
            justifyContent: 'center',
            minHeight: 44,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.xs,
          }}>
          <AppText variant="label" style={{ color: theme.colors.inverseText }}>
            {failedActionLabel}
          </AppText>
        </PressableScale>
      ) : null}
    </View>
  );
}
