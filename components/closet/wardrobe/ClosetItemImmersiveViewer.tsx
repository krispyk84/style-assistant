import { useState } from 'react';
import { Modal, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { useReduceMotionEnabled, ZoomableImage } from '@/components/ui/zoomable-image';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── A single garment image, pinch-and-zoomable ──────────────────────────────
//
// DESIGN.md's wardrobe capture/detail redesign, part II.12-13: the closet
// item detail hero image is a core reference asset and deserves the same
// high-quality zoom the Immersive Outfit Viewer already gives a complete
// look — reuses that exact gesture engine (ZoomableImage) rather than
// building a second one, with a much smaller chrome (one close control, an
// optional title) since there's only ever one image and no piece-list
// sheet here. Same Modal + nested SafeAreaProvider + GestureHandlerRootView
// pattern the Immersive Outfit Viewer uses, for the same reason: RN's core
// `Modal` opens its own native window on iOS, so `useSafeAreaInsets()`
// needs a SafeAreaProvider mounted inside it to read real insets.

type Props = {
  imageUrl: string;
  title?: string;
  onClose: () => void;
};

export function ClosetItemImmersiveViewer({ imageUrl, title, onClose }: Props) {
  const reduceMotionEnabled = useReduceMotionEnabled();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <ClosetItemImmersiveViewerBody imageUrl={imageUrl} title={title} onClose={onClose} reduceMotionEnabled={reduceMotionEnabled} />
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Modal>
  );
}

const CANVAS_COLOR = '#F4F3F0';

function ClosetItemImmersiveViewerBody({
  imageUrl,
  title,
  onClose,
  reduceMotionEnabled,
}: Props & { reduceMotionEnabled: boolean }) {
  const { theme } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [headerHeight, setHeaderHeight] = useState(insets.top + 52);
  const chromeProgress = useSharedValue(1);

  return (
    <View style={{ flex: 1, backgroundColor: CANVAS_COLOR }}>
      <ZoomableImage
        uri={imageUrl}
        accessibilityLabel={title}
        active
        canvasColor={CANVAS_COLOR}
        reduceMotionEnabled={reduceMotionEnabled}
        fullWidth={width}
        fullHeight={height}
        canvasTop={headerHeight}
        canvasBottomInset={insets.bottom + spacing.md}
        chromeProgress={chromeProgress}
      />

      <View
        onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          left: 0,
          paddingHorizontal: spacing.lg,
          paddingTop: insets.top + spacing.sm,
          paddingBottom: spacing.sm,
          position: 'absolute',
          right: 0,
          top: 0,
        }}>
        <AppText variant="itemTitle" numberOfLines={1} style={{ color: theme.colors.onImageInk, flex: 1, marginRight: spacing.md }}>
          {title}
        </AppText>
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }}>
          <AppIcon color={theme.colors.onImageInk} name="close" size={22} />
        </PressableScale>
      </View>
    </View>
  );
}
