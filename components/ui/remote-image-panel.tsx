import { Image, type ImageContentFit } from 'expo-image';
import { useEffect, useState } from 'react';
import { ImageStyle, StyleProp, View } from 'react-native';

import { spacing, theme } from '@/constants/theme';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { buildAuthenticatedImageSource } from '@/lib/api/authenticated-image-source';

// See GeneratedSketchPanel.tsx's own copy of this note: expo-image's
// contentFit has no 'stretch' value (RN Image's naming) -- its equivalent
// is 'fill'. Kept local since each file's public resizeMode prop predates
// the expo-image move and already has real callers passing RN-style values.
function toContentFit(resizeMode: 'cover' | 'contain' | 'stretch' | 'center'): ImageContentFit {
  if (resizeMode === 'stretch') return 'fill';
  if (resizeMode === 'center') return 'none';
  return resizeMode;
}

const IMAGE_CROSSFADE_MS = 250;

/** Standard portrait aspect ratio for all generated outfit sketches (width:height = 2:3). */
export const SKETCH_ASPECT_RATIO = 2 / 3;

type RemoteImagePanelProps = {
  uri: string | null | undefined;
  aspectRatio?: number;
  minHeight?: number;
  fallbackTitle: string;
  fallbackMessage: string;
  style?: StyleProp<ImageStyle>;
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  /** 0 for edge-to-edge hero placements whose OUTER container already clips/rounds — every other caller keeps the default. */
  borderRadius?: number;
  /** Opens the Immersive Outfit Viewer (components/ui/immersive-outfit-viewer.tsx) for this illustration — set by callers displaying a complete outfit, per DESIGN.md's "Immersive Outfit Viewer" section. Omitted entirely for imagery that isn't a full outfit (e.g. a single closet item). */
  onPressImage?: () => void;
  imageAccessibilityLabel?: string;
};

export function RemoteImagePanel({
  uri,
  aspectRatio = 3 / 4,
  minHeight = 280,
  fallbackTitle,
  fallbackMessage,
  style,
  resizeMode = 'cover',
  borderRadius = 22,
  onPressImage,
  imageAccessibilityLabel,
}: RemoteImagePanelProps) {
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(Boolean(uri));

  useEffect(() => {
    setHasError(false);
    setIsLoading(Boolean(uri));
  }, [uri]);

  useEffect(() => {
    if (!uri || !isLoading) {
      return;
    }

    const timeout = setTimeout(() => {
      setHasError(true);
      setIsLoading(false);
    }, 8000);

    return () => clearTimeout(timeout);
  }, [uri, isLoading]);

  if (!uri || hasError) {
    return (
      <FallbackCard
        minHeight={minHeight}
        title={fallbackTitle}
        message={fallbackMessage}
      />
    );
  }

  const image = (
    <Image
      // Phase 01B: backend-hosted sketch URLs require auth — the helper
      // attaches the session Bearer <redacted> only for our own API URLs.
      source={buildAuthenticatedImageSource(uri)}
      onError={() => {
        setHasError(true);
        setIsLoading(false);
      }}
      onLoad={() => setIsLoading(false)}
      contentFit={toContentFit(resizeMode)}
      transition={IMAGE_CROSSFADE_MS}
      accessibilityLabel={imageAccessibilityLabel}
      style={[
        {
          aspectRatio,
          backgroundColor: theme.colors.card,
          borderRadius,
          width: '100%',
        },
        style,
      ]}
    />
  );

  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: theme.colors.card,
        borderRadius,
        justifyContent: 'center',
        minHeight,
        overflow: 'hidden',
      }}>
      {onPressImage ? (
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
      ) : (
        image
      )}
      {isLoading ? (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.card,
            bottom: 0,
            justifyContent: 'center',
            left: 0,
            position: 'absolute',
            right: 0,
            top: 0,
          }}>
          <VestureOrbit size="standard" />
        </View>
      ) : null}
    </View>
  );
}

function FallbackCard({
  minHeight,
  title,
  message,
}: {
  minHeight: number;
  title: string;
  message: string;
}) {
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: theme.colors.card,
        borderColor: theme.colors.border,
        borderRadius: 22,
        borderWidth: 1,
        justifyContent: 'center',
        minHeight,
        padding: spacing.lg,
      }}>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="sectionTitle" style={{ textAlign: 'center' }}>
          {title}
        </AppText>
        <AppText tone="muted" style={{ textAlign: 'center' }}>
          {message}
        </AppText>
      </View>
    </View>
  );
}
