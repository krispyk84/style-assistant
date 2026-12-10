import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useReduceMotionEnabled } from '@/hooks/use-reduce-motion';
import { shouldClaimSheetDrag, shouldDismissSheetDrag } from '@/lib/sheet-gesture';

type BottomSheetModalProps = {
  visible: boolean;
  /** Called for every user-initiated dismissal: backdrop tap, drag-down, Android back, VoiceOver escape. The parent sets `visible` false; the exit animation then plays. */
  onClose: () => void;
  maxHeight?: number | `${number}%`;
  children: ReactNode;
  /** Show the drag handle (default true). The handle is also the drag-to-dismiss surface, so the sheet's own content can scroll freely. */
  showHandle?: boolean;
  /** Fires once the exit animation has finished and the Modal has unmounted -- for a parent that must not unmount the sheet (or present another native view) until it's fully gone. */
  onDismissed?: () => void;
  /** VoiceOver label for the sheet container. */
  accessibilityLabel?: string;
};

/**
 * Vesture's canonical bottom sheet -- DESIGN.md → Navigation architecture →
 * "Presentation patterns" (short decisions) and Component anatomy → Sheets.
 *
 * Contract it owns, so call sites don't:
 *   - `colors.overlay` backdrop (opacity only, never translates) that closes the sheet on tap
 *   - `colors.surface` fill, `radius.lg` top corners, drag handle
 *   - drag-to-dismiss on the handle, settled by distance + velocity (`lib/sheet-gesture.ts`), snap-back on `motion.spring.standard`
 *   - its own nested `SafeAreaProvider`: a core RN `Modal` is a separate native
 *     window on iOS, so insets read from the app's outer provider can't be
 *     trusted here (the documented Immersive Viewer / Closet Item Detail gotcha)
 *   - bottom home-indicator inset, and a top inset so a tall sheet never reaches the Dynamic Island
 *   - keyboard avoidance (iOS `padding`) for sheets that contain a text field
 *   - motion tokens: enter `motion.duration.modal` cubic-out, exit `motion.duration.crossfade`
 *   - Reduce Motion: no slide -- the sheet crossfades in/out in place
 *   - children stay mounted through the exit animation (no content flash), and
 *     re-opening mid-exit reverses from the current position
 *
 * Backdrop and sheet are separate Animated.Views (backdrop fades, sheet
 * slides) -- an `animationType="slide"` Modal whose wrapper carries the
 * overlay colour drags a hard backdrop edge up the screen.
 */
export function BottomSheetModal({
  visible,
  onClose,
  maxHeight = '75%',
  children,
  showHandle = true,
  onDismissed,
  accessibilityLabel,
}: BottomSheetModalProps) {
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotionEnabled();
  const offscreen = windowHeight;

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetOpacity = useRef(new Animated.Value(1)).current;
  const sheetTranslateY = useRef(new Animated.Value(offscreen)).current;

  // `mounted` drives Modal presence so the exit animation can finish before
  // the Modal unmounts: visible=false → animate out → unmount.
  const [mounted, setMounted] = useState(visible);
  const visibleRef = useRef(visible);
  const onCloseRef = useRef(onClose);
  const onDismissedRef = useRef(onDismissed);
  onCloseRef.current = onClose;
  onDismissedRef.current = onDismissed;

  function animateIn() {
    if (reduceMotion) {
      sheetTranslateY.setValue(0);
      Animated.parallel([
        Animated.timing(backdropOpacity, { toValue: 1, duration: motion.duration.crossfade, useNativeDriver: true }),
        Animated.timing(sheetOpacity, { toValue: 1, duration: motion.duration.crossfade, useNativeDriver: true }),
      ]).start();
      return;
    }
    sheetOpacity.setValue(1);
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 1, duration: motion.duration.crossfade, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: motion.duration.modal,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }

  function animateOut() {
    const sheetExit = reduceMotion
      ? Animated.timing(sheetOpacity, { toValue: 0, duration: motion.duration.crossfade, useNativeDriver: true })
      : Animated.timing(sheetTranslateY, {
          toValue: offscreen,
          duration: motion.duration.crossfade,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        });
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 0, duration: motion.duration.crossfade, useNativeDriver: true }),
      sheetExit,
    ]).start(({ finished }) => {
      // Re-opened mid-exit (or the animation was interrupted): stay mounted.
      if (!finished || visibleRef.current) return;
      sheetTranslateY.setValue(offscreen);
      setMounted(false);
      onDismissedRef.current?.();
    });
  }

  useEffect(() => {
    visibleRef.current = visible;
    if (visible) {
      if (mounted) animateIn();
      else setMounted(true);
    } else if (mounted) {
      animateOut();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // A fresh mount animates in once the Modal exists.
  useEffect(() => {
    if (mounted && visibleRef.current) animateIn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) => shouldClaimSheetDrag(gs.dy, gs.dx),
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) sheetTranslateY.setValue(gs.dy);
      },
      onPanResponderRelease: (_, gs) => {
        if (shouldDismissSheetDrag(gs.dy, gs.vy)) {
          onCloseRef.current();
        } else {
          Animated.spring(sheetTranslateY, { toValue: 0, useNativeDriver: true, ...motion.spring.standard }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(sheetTranslateY, { toValue: 0, useNativeDriver: true, ...motion.spring.standard }).start();
      },
    }),
  ).current;

  if (!mounted) return null;

  return (
    <Modal animationType="none" transparent visible statusBarTranslucent onRequestClose={onClose}>
      {/* Nested provider: see the component comment -- insets inside a Modal's own window. */}
      <SafeAreaProvider>
        <SheetLayout
          accessibilityLabel={accessibilityLabel}
          backdropOpacity={backdropOpacity}
          maxHeight={maxHeight}
          onClose={onClose}
          panHandlers={panResponder.panHandlers}
          sheetOpacity={sheetOpacity}
          sheetTranslateY={sheetTranslateY}
          showHandle={showHandle}>
          {children}
        </SheetLayout>
      </SafeAreaProvider>
    </Modal>
  );
}

type SheetLayoutProps = {
  backdropOpacity: Animated.Value;
  sheetOpacity: Animated.Value;
  sheetTranslateY: Animated.Value;
  maxHeight: number | `${number}%`;
  onClose: () => void;
  panHandlers: ReturnType<typeof PanResponder.create>['panHandlers'];
  showHandle: boolean;
  accessibilityLabel?: string;
  children: ReactNode;
};

// Split out so `useSafeAreaInsets()` runs INSIDE the nested provider.
function SheetLayout({
  backdropOpacity,
  sheetOpacity,
  sheetTranslateY,
  maxHeight,
  onClose,
  panHandlers,
  showHandle,
  accessibilityLabel,
  children,
}: SheetLayoutProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <>
      {/* Backdrop — full-screen, opacity only, closes the sheet on tap */}
      <Pressable
        accessibilityLabel="Dismiss"
        accessibilityRole="button"
        onPress={onClose}
        style={{ bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }}
        testID="bottom-sheet-backdrop">
        <Animated.View
          style={{
            backgroundColor: theme.colors.overlay,
            bottom: 0,
            left: 0,
            opacity: backdropOpacity,
            position: 'absolute',
            right: 0,
            top: 0,
          }}
        />
      </Pressable>

      {/* box-none: taps above the sheet fall through to the backdrop */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
        style={{ flex: 1, justifyContent: 'flex-end', paddingTop: insets.top }}>
        <Animated.View
          accessibilityLabel={accessibilityLabel}
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          testID="bottom-sheet-surface"
          style={{
            backgroundColor: theme.colors.surface,
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            maxHeight,
            opacity: sheetOpacity,
            overflow: 'hidden',
            paddingBottom: insets.bottom,
            transform: [{ translateY: sheetTranslateY }],
          }}>
          {showHandle ? (
            <View
              {...panHandlers}
              accessible={false}
              style={{ alignItems: 'center', paddingBottom: spacing.xs, paddingTop: spacing.sm }}
              testID="bottom-sheet-handle">
              <View style={{ backgroundColor: theme.colors.border, borderRadius: radius.pill, height: 4, width: 40 }} />
            </View>
          ) : null}
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </>
  );
}
