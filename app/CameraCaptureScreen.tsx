import { CameraView } from 'expo-camera';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { fontFamilies, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { TIMER_OPTIONS, useCameraCapture } from './useCameraCapture';

export default function CameraCaptureScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const {
    permission,
    requestPermission,
    cameraRef,
    timerDelay,
    countdown,
    isCapturing,
    facing,
    handleCapture,
    selectTimer,
    flipCamera,
    clearCountdown,
    cancel,
  } = useCameraCapture();

  if (!permission) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
        <AppText style={{ color: theme.colors.onImageText }}>Loading camera…</AppText>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl }}>
        <AppText style={{ color: theme.colors.onImageText, textAlign: 'center' }}>Camera access is required to take a selfie.</AppText>
        <PressableScale
          onPress={requestPermission}
          style={{ backgroundColor: theme.colors.onImageText, borderRadius: radius.pill, paddingHorizontal: spacing.xl, paddingVertical: spacing.md }}>
          <AppText style={{ color: theme.colors.onImageInk }}>Allow camera</AppText>
        </PressableScale>
        <PressableScale onPress={cancel}>
          <AppText style={{ color: theme.colors.onImageMutedText, marginTop: spacing.sm }}>Cancel</AppText>
        </PressableScale>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {/* Camera viewfinder */}
      <CameraView
        ref={cameraRef}
        style={{ flex: 1 }}
        facing={facing}
      />

      {/* Flip camera button — top-right corner */}
      {countdown === null ? (
        <PressableScale
          accessibilityLabel="Flip camera"
          accessibilityRole="button"
          hitSlop={2}
          onPress={flipCamera}
          style={{
            position: 'absolute',
            top: insets.top + spacing.md,
            right: spacing.lg,
            backgroundColor: theme.colors.imageScrim,
            borderRadius: radius.pill,
            padding: spacing.sm,
          }}>
          <AppIcon name="camera-flip" size={26} color={theme.colors.onImageText} />
        </PressableScale>
      ) : null}

      {/* Countdown overlay — full-screen dark backdrop with large number */}
      {countdown !== null ? (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(0,0,0,0.5)',
          }}>
          {/* Use raw Text to avoid lineHeight conflict from AppText body variant */}
          <Text
            style={{
              color: '#FFFFFF',
              fontFamily: fontFamilies.semibold,
              fontSize: 120,
              lineHeight: 140,
              textAlign: 'center',
              textShadowColor: 'rgba(0,0,0,0.6)',
              textShadowOffset: { width: 0, height: 2 },
              textShadowRadius: 8,
            }}>
            {countdown}
          </Text>
          <PressableScale
            onPress={clearCountdown}
            style={{
              marginTop: spacing.lg,
              backgroundColor: 'rgba(255,255,255,0.2)',
              borderRadius: radius.pill,
              borderWidth: 1,
              borderColor: theme.colors.onImageBorder,
              paddingHorizontal: spacing.xl,
              paddingVertical: spacing.sm,
            }}>
            <AppText style={{ color: theme.colors.onImageText }}>Cancel</AppText>
          </PressableScale>
        </View>
      ) : null}

      {/* Controls bar at the bottom */}
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          paddingBottom: insets.bottom + spacing.lg,
          paddingTop: spacing.lg,
          paddingHorizontal: spacing.xl,
          backgroundColor: 'rgba(0,0,0,0.55)',
          gap: spacing.lg,
          alignItems: 'center',
        }}>

        {/* Timer selector */}
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {TIMER_OPTIONS.map((option) => {
            const selected = timerDelay === option;
            return (
              <PressableScale
                key={option}
                accessibilityLabel={`Timer ${option === 0 ? 'off' : `${option} seconds`}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => selectTimer(option)}
                style={{
                  alignItems: 'center',
                  backgroundColor: selected ? theme.colors.onImageText : 'rgba(255,255,255,0.15)',
                  borderColor: selected ? theme.colors.onImageText : 'rgba(255,255,255,0.3)',
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  minWidth: 52,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs,
                }}>
                <AppText variant="label" style={{ color: selected ? theme.colors.onImageInk : theme.colors.onImageText }}>
                  {option === 0 ? 'Off' : `${option}s`}
                </AppText>
              </PressableScale>
            );
          })}
        </View>

        {/* Shutter row: cancel | capture | spacer */}
        <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%', justifyContent: 'space-between' }}>
          <PressableScale
            onPress={cancel}
            style={{ width: 56, alignItems: 'center' }}>
            <AppText style={{ color: theme.colors.onImageText }}>Cancel</AppText>
          </PressableScale>

          {/* Shutter button */}
          <PressableScale
            accessibilityLabel="Take photo"
            accessibilityRole="button"
            onPress={countdown !== null ? undefined : handleCapture}
            disabled={isCapturing || countdown !== null}
            style={{
              width: 72,
              height: 72,
              borderRadius: radius.pill,
              backgroundColor: isCapturing || countdown !== null ? 'rgba(255,255,255,0.4)' : theme.colors.onImageText,
              borderWidth: 4,
              borderColor: 'rgba(255,255,255,0.6)',
            }}
          />

          {/* Spacer to balance cancel */}
          <View style={{ width: 56 }} />
        </View>
      </View>
    </View>
  );
}
