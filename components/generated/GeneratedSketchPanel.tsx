import { ActivityIndicator, Image, Pressable, View } from 'react-native';

import { AnimatedLoadingBar } from '@/components/generated/AnimatedLoadingBar';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { RemoteImagePanel, SKETCH_ASPECT_RATIO } from '@/components/ui/remote-image-panel';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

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
  borderRadius?: number;
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  pendingTitle?: string;
  pendingMessage?: string;
  fallbackTitle?: string;
  fallbackMessage?: string;
  /** Set only for status === 'failed' -- the real underlying failure reason, appended to fallbackMessage so a diagnosable cause isn't hidden behind the generic copy. */
  failedDetail?: string | null;
  loadingLabel?: string;
  idleLabel?: string;
  failedLabel?: string;
  actionLabel?: string;
  failedActionLabel?: string;
  isRegenerating?: boolean;
  regeneratingLabel?: string;
  onAction?: () => void;
};

export function GeneratedSketchPanel({
  status,
  imageUrl,
  mode = 'large',
  minHeight = 400,
  unavailableMinHeight = 180,
  aspectRatio = SKETCH_ASPECT_RATIO,
  borderRadius = 22,
  resizeMode = 'contain',
  pendingTitle = 'Rendering sketch...',
  pendingMessage = 'This illustration will appear automatically when it is ready.',
  fallbackTitle = 'Sketch unavailable',
  fallbackMessage = 'The outfit details are still usable even when the illustration is unavailable.',
  loadingLabel = 'Generating sketch...',
  idleLabel = 'No sketch yet',
  failedLabel = 'Sketch failed. Try again.',
  actionLabel = 'Generate Sketch',
  failedActionLabel = 'Retry Sketch',
  failedDetail = null,
  isRegenerating = false,
  regeneratingLabel = 'Finding a new outfit...',
  onAction,
}: GeneratedSketchPanelProps) {
  const { theme } = useTheme();
  const hasImage = status === 'ready' && Boolean(imageUrl);

  if (mode === 'compact') {
    if (hasImage) {
      return (
        <Image
          source={{ uri: imageUrl! }}
          style={{ aspectRatio, width: '100%' }}
          resizeMode={resizeMode}
        />
      );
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
          <AppText style={{ color: theme.colors.mutedText, fontSize: 12, textAlign: 'center' }}>
            {regeneratingLabel}
          </AppText>
          <AnimatedLoadingBar height={3} marginBottom={0} />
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
            gap: spacing.xs,
            justifyContent: 'center',
            width: '100%',
          }}>
          <ActivityIndicator color={theme.colors.subtleText} size="small" />
          <AppText style={{ color: theme.colors.mutedText, fontSize: 12 }}>
            {loadingLabel}
          </AppText>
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
        <AppText style={{ color: theme.colors.mutedText, fontSize: 12, textAlign: 'center' }}>
          {status === 'failed' ? failedLabel : idleLabel}
        </AppText>
        {onAction ? (
          <Pressable
            onPress={onAction}
            style={{
              backgroundColor: theme.colors.text,
              borderRadius: 999,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs,
            }}>
            <AppText
              style={{
                color: theme.colors.inverseText,
                fontFamily: theme.fonts.sansMedium, fontWeight: '600',
                fontSize: 11,
                letterSpacing: 0.6,
                textTransform: 'uppercase',
              }}>
              {status === 'failed' ? failedActionLabel : actionLabel}
            </AppText>
          </Pressable>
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
      />
    );
  }

  // Pending/fallback states still get a visible border when boxed (borderRadius > 0);
  // an edge-to-edge hero placement (borderRadius=0) omits it since the outer container already frames it.
  const boxed = borderRadius > 0;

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
        }}>
        <AnimatedLoadingBar />
        <View style={{ gap: spacing.xs }}>
          <AppText variant="sectionTitle" style={{ textAlign: 'center' }}>
            {pendingTitle}
          </AppText>
          <AppText tone="muted" style={{ textAlign: 'center' }}>
            {pendingMessage}
          </AppText>
        </View>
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
      }}>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="sectionTitle" style={{ textAlign: 'center' }}>
          {fallbackTitle}
        </AppText>
        <AppText tone="muted" style={{ textAlign: 'center' }}>
          {fallbackMessage}
        </AppText>
        {status === 'failed' && failedDetail ? (
          <AppText style={{ color: theme.colors.subtleText, fontSize: 11, textAlign: 'center' }}>
            {failedDetail}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}
