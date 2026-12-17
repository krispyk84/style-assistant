import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import {
  ImmersiveViewerDetailSheet,
  type ImmersiveViewerAction,
  type ImmersiveViewerDetail,
} from '@/components/ui/immersive-viewer-detail-sheet';
import { useReduceMotionEnabled, ZoomableImage } from '@/components/ui/zoomable-image';
import { ZoomHintOverlay } from '@/components/ui/zoom-hint-overlay';
import { motion, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { hapticSwipeDiscard, hapticSwipeLike } from '@/lib/haptics';
import { estimateFooterHeightFallback, estimateHeaderHeightFallback } from '@/lib/immersive-viewer-layout';
import { resolveOutfitDetailsDestination } from '@/lib/immersive-viewer-navigation';

// ── Vesture's Immersive Outfit Viewer ────────────────────────────────────────
//
// DESIGN.md's "Immersive Outfit Viewer" section. One reusable full-screen
// component, opened via contexts/immersive-viewer-context.tsx's
// useImmersiveViewer() hook from anywhere a complete outfit illustration is
// shown (Home, Looks/Lookbook, Week, Travel Planner, Results/tier detail).
//
// SAFE AREA: this is presented through React Native's core `Modal`, which
// on iOS creates its OWN native window/root -- a SEPARATE native surface
// from the one the app's outer (expo-router-provided) SafeAreaProvider
// measures. useSafeAreaInsets() called from a component that is merely a
// REACT descendant of that outer provider, but mounted inside this Modal,
// is a documented react-native-safe-area-context gotcha: the insets value
// it returns cannot be trusted to reflect THIS presentation context. The
// fix (per that library's own guidance for exactly this scenario) is a
// SECOND, nested <SafeAreaProvider> mounted INSIDE the Modal's own content
// -- not a blind guess, and not a reason to avoid the hook. `ImmersiveOutfitViewer`
// below renders only the Modal + that nested provider; `ImmersiveOutfitViewerBody`
// is the actual content, a child of that nested provider, so its own
// useSafeAreaInsets() call reads real insets for this exact native surface.
// No other `<SafeAreaView>`/manual-inset combination is introduced anywhere
// else in this component -- each inset value is read and applied exactly
// once (top padding on the header, bottom padding on the footer), so there
// is no double-counted inset.
//
// LAYOUT: three regions -- a header pinned to the safe-area top, a footer
// pinned to the safe-area bottom, and the illustration's own "display box"
// sized to sit between them (see zoomable-image.tsx's header comment for
// why that box is implemented as an animated absolute rect rather than a
// literal flex column -- it needs to resize in lockstep with the chrome
// fade on the UI thread, which a flex re-layout can't drive as reliably).
// Header/footer heights are MEASURED via onLayout, never assumed/hardcoded.
//
// NO blurred/gradient background: a single flat `viewerCanvas` fill behind
// the illustration (see constants/theme.ts's comment for why that color is
// fixed regardless of the surrounding app's light/dark mode) -- removed
// entirely per design direction; some aspect ratios legitimately leave
// visible canvas above/below the artwork, which is accepted, not disguised.
//
// Entrance/exit is a coordinated fade+scale crossfade (core Animated, same
// family as every other sheet in the app) rather than a literal measured-
// rect shared-element morph -- per the brief's own explicit fallback
// ("reliability and fluidity take precedence over animation complexity").
// Pinch/pan/double-tap/single-tap live in ZoomableImage (Reanimated +
// react-native-gesture-handler); horizontal swipe between looks is the
// ScrollView's native paging, deliberately NOT a hand-rolled gesture, so it
// never fights ZoomableImage's own vertical pan.

export type ImmersiveViewerLook = {
  /** Stable key -- a requestId, tier slug, day key, etc. */
  id: string;
  imageUrl: string;
  /** VoiceOver description of the illustration itself -- falls back to detail?.title, then a generic label. */
  accessibilityLabel?: string;
  detail?: ImmersiveViewerDetail;
  actions?: ImmersiveViewerAction[];
  isFavourite?: boolean;
  onToggleFavourite?: () => void;
  /**
   * Where "Outfit details" navigates for this specific look — its own
   * canonical Outfit Details screen (e.g. `/tier/[tier]`), when the calling
   * screen doesn't already show it. Omit when this look's id is included in
   * the viewer session's own `openedFromLookIds` (the calling screen IS
   * that details screen) — see lib/immersive-viewer-navigation.ts.
   */
  detailHref?: Href;
};

export type { ImmersiveViewerAction, ImmersiveViewerDetail } from '@/components/ui/immersive-viewer-detail-sheet';

type Props = {
  looks: ImmersiveViewerLook[];
  initialIndex: number;
  onClose: () => void;
  onIndexChange?: (index: number) => void;
  /** See contexts/immersive-viewer-context.tsx's OpenOptions — ids the calling screen already presents in full. */
  openedFromLookIds?: string[];
};

// Fixed regardless of the surrounding app's light/dark mode -- the chrome
// sits on the viewer's own always-near-white canvas (viewerCanvas), not on
// the app's normal background, so its contrast reference is the canvas,
// not the app theme. Matches lightTheme's text/mutedText values exactly.
const CHROME_INK = '#1C1C1E';
const CHROME_MUTED = '#6E6E73';

// 44x44 accessible touch target with a restrained ~22pt visible icon and NO
// filled circular background -- DESIGN.md: "do not confuse a large touch
// target with a requirement for a large visible circular container."
// Legible by construction since chrome only ever sits over the flat canvas
// in its resting (chrome-visible) position, never over the artwork itself.
function ChromeButton({
  icon,
  onPress,
  accessibilityLabel,
  filled = false,
}: {
  icon: AppIconName;
  onPress: () => void;
  accessibilityLabel: string;
  filled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }}>
      {/* CP03B: 2.2 is the old 14-grid 1.3 rescaled by 24/14 — the viewer's
          chrome icons keep their exact shipped stroke thickness. `filled`
          (bookmark-filled) ignores strokeWidth; 0 there is harmless. */}
      <AppIcon name={icon} color={CHROME_INK} size={22} strokeWidth={filled ? 0 : 2.2} />
    </Pressable>
  );
}

export function ImmersiveOutfitViewer(props: Props) {
  const reduceMotionEnabled = useReduceMotionEnabled();

  return (
    // onRequestClose is a hardware-back-button/escape-gesture concern (iOS
    // doesn't route a dismiss gesture through this Modal); it calls onClose
    // directly rather than threading the Body's own animated handleClose
    // out through a ref purely for an Android-only, not-currently-deployed
    // affordance.
    <Modal visible transparent animationType="none" onRequestClose={props.onClose}>
      {/* See header comment -- a Modal needs its own nested SafeAreaProvider
          for useSafeAreaInsets() to read real insets inside it. */}
      <SafeAreaProvider>
        {/* RN's Modal renders into its own native host -- react-native-gesture-handler
            needs its own root INSIDE that host; the app's outer root doesn't cover it. */}
        <GestureHandlerRootView style={{ flex: 1 }}>
          <ImmersiveOutfitViewerBody {...props} reduceMotionEnabled={reduceMotionEnabled} />
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Modal>
  );
}

function ImmersiveOutfitViewerBody({
  looks,
  initialIndex,
  onClose,
  onIndexChange,
  openedFromLookIds,
  reduceMotionEnabled,
}: Props & { reduceMotionEnabled: boolean }) {
  const { theme } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [detailVisible, setDetailVisible] = useState(false);
  const [zoomedPages, setZoomedPages] = useState<Set<number>>(new Set());

  // Gesture-discovery hint lifecycle (DESIGN.md's "Gesture discoverability"):
  // `hintReady` flips true once, after the entrance transition finishes —
  // both flip only once per mount (a fresh mount = a fresh viewer session,
  // the context unmounts/remounts the whole body on every open()), so
  // nothing here needs to guard against replaying on a swipe, a sheet
  // toggle, or an ordinary re-render. `hintCancelled` flips true the moment
  // the user starts any real gesture of their own.
  const [hintReady, setHintReady] = useState(false);
  const [hintCancelled, setHintCancelled] = useState(false);
  function cancelHint() {
    setHintCancelled(true);
  }

  // Measured, not assumed -- a sensible estimate (insets + the known
  // touch-target/typography sizes below) is used only for the first frame,
  // before onLayout reports the real number, so there's no 0-height flash.
  const [headerHeight, setHeaderHeight] = useState(() => estimateHeaderHeightFallback(insets.top));
  const [footerHeight, setFooterHeight] = useState(() => estimateFooterHeightFallback(insets.bottom));

  const scrollRef = useRef<ScrollView>(null);
  const modalOpacity = useRef(new Animated.Value(0)).current;
  const modalScale = useRef(new Animated.Value(reduceMotionEnabled ? 1 : 0.94)).current;
  const chromeOpacity = useRef(new Animated.Value(1)).current;
  // Shared with every ZoomableImage page -- 1 = chrome visible (display box
  // inset by header/footer), 0 = chrome hidden (display box fills the full
  // page). Toggling chrome animates this and chromeOpacity together so the
  // illustration's resize and the chrome's fade read as one coordinated
  // transition, never two independent ones.
  const chromeProgress = useSharedValue(1);

  const currentLook = looks[currentIndex];
  const isAnyZoomed = zoomedPages.size > 0;

  // Entrance -- a coordinated fade+scale "bloom" (see header comment). The
  // gesture-discovery hint begins only once this has genuinely settled
  // (`finished`), never layered on top of the entrance motion itself.
  useEffect(() => {
    Animated.parallel([
      Animated.timing(modalOpacity, { toValue: 1, duration: reduceMotionEnabled ? motion.duration.crossfade : motion.duration.detail, useNativeDriver: true }),
      Animated.timing(modalScale, {
        toValue: 1,
        duration: motion.duration.detail,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) setHintReady(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // `afterClose` runs only once the close animation has genuinely finished
  // -- e.g. "Outfit details" pushing a new route only after this modal is
  // actually gone, never two competing navigation animations at once.
  const handleClose = useCallback((afterClose?: () => void) => {
    Animated.parallel([
      Animated.timing(modalOpacity, { toValue: 0, duration: motion.duration.crossfade, useNativeDriver: true }),
      Animated.timing(modalScale, {
        toValue: reduceMotionEnabled ? 1 : 0.94,
        duration: motion.duration.crossfade,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        onClose();
        afterClose?.();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, reduceMotionEnabled]);

  // "Outfit details" -- DESIGN.md's "Bidirectional navigation": either
  // dismiss (the calling screen already shows this exact look's details
  // behind the modal) or dismiss-then-push (anywhere else, or after
  // swiping to a different alternative than the one that opened the
  // viewer) -- see lib/immersive-viewer-navigation.ts for the full rule.
  // Closes the local sheet instantly if it's open (no separate slide-down)
  // since the whole modal is about to fade out as one coordinated motion.
  function handleOutfitDetails() {
    setDetailVisible(false);
    const destination = resolveOutfitDetailsDestination({
      lookId: currentLook.id,
      detailHref: currentLook.detailHref,
      openedFromLookIds,
    });
    if (destination.mode === 'navigate') {
      handleClose(() => router.push(destination.href));
    } else {
      handleClose();
    }
  }

  function toggleChrome() {
    if (detailVisible) return; // the sheet owns chrome visibility while open
    cancelHint();
    setChromeVisible((visible) => {
      const next = !visible;
      const duration = reduceMotionEnabled ? 0 : motion.duration.crossfade;
      Animated.timing(chromeOpacity, { toValue: next ? 1 : 0, duration, useNativeDriver: true }).start();
      chromeProgress.value = withTiming(next ? 1 : 0, { duration });
      return next;
    });
  }

  function goToIndex(index: number, options?: { animated?: boolean }) {
    const clamped = Math.max(0, Math.min(looks.length - 1, index));
    if (clamped === currentIndex) return;
    scrollRef.current?.scrollTo({ x: clamped * width, animated: options?.animated ?? true });
    setCurrentIndex(clamped);
    onIndexChange?.(clamped);
  }

  function handleMomentumScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (width <= 0) return;
    const index = Math.round(e.nativeEvent.contentOffset.x / width);
    if (index !== currentIndex) {
      setCurrentIndex(index);
      onIndexChange?.(index);
      // A commit-feeling haptic for the deliberate "I've moved to a
      // different look" moment -- reusing the existing swipe vocabulary
      // (lib/haptics.ts) rather than inventing a new call.
      if (index > currentIndex) void hapticSwipeLike();
      else void hapticSwipeDiscard();
    }
  }

  function setPageZoomed(index: number, zoomed: boolean) {
    if (zoomed) cancelHint();
    setZoomedPages((current) => {
      const next = new Set(current);
      if (zoomed) next.add(index);
      else next.delete(index);
      return next;
    });
  }

  function handleHeaderLayout(e: LayoutChangeEvent) {
    const measured = e.nativeEvent.layout.height;
    if (measured > 0 && Math.abs(measured - headerHeight) > 0.5) setHeaderHeight(measured);
  }

  function handleFooterLayout(e: LayoutChangeEvent) {
    const measured = e.nativeEvent.layout.height;
    if (measured > 0 && Math.abs(measured - footerHeight) > 0.5) setFooterHeight(measured);
  }

  if (!currentLook) return null;

  const positionLabel = looks.length > 1
    ? `${String(currentIndex + 1).padStart(2, '0')} / ${String(looks.length).padStart(2, '0')}`
    : null;
  const footerTitle = currentLook.detail?.title;
  const footerSubtitle = currentLook.detail?.subtitle;

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: theme.colors.viewerCanvas, opacity: modalOpacity, transform: [{ scale: modalScale }] },
      ]}>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        scrollEnabled={!isAnyZoomed}
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={cancelHint}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        contentOffset={{ x: initialIndex * width, y: 0 }}
        style={StyleSheet.absoluteFill}>
        {looks.map((look, index) => (
          <ZoomableImage
            key={look.id}
            uri={look.imageUrl}
            accessibilityLabel={look.accessibilityLabel ?? look.detail?.title ?? 'Outfit illustration'}
            active={index === currentIndex}
            canvasColor={theme.colors.viewerCanvas}
            reduceMotionEnabled={reduceMotionEnabled}
            fullWidth={width}
            fullHeight={height}
            canvasTop={headerHeight}
            canvasBottomInset={footerHeight}
            chromeProgress={chromeProgress}
            onZoomChange={(zoomed) => setPageZoomed(index, zoomed)}
            onSingleTap={toggleChrome}
            onSwipeUp={() => { cancelHint(); setDetailVisible(true); }}
            onSwipeDown={() => handleClose()}
            onGestureBegin={cancelHint}
            onAccessibilityNext={index < looks.length - 1 ? () => goToIndex(index + 1) : undefined}
            onAccessibilityPrevious={index > 0 ? () => goToIndex(index - 1) : undefined}
          />
        ))}
      </ScrollView>

      <ZoomHintOverlay
        play={hintReady}
        cancelled={hintCancelled}
        centerX={width / 2}
        centerY={headerHeight + (height - headerHeight - footerHeight) / 2}
        reduceMotionEnabled={reduceMotionEnabled}
      />

      {/* A. Top controls -- pinned to the real safe-area top inset, never a
          hardcoded status-bar height or a percentage of screen height. */}
      <Animated.View
        onLayout={handleHeaderLayout}
        pointerEvents={chromeVisible ? 'box-none' : 'none'}
        style={[
          { position: 'absolute', top: 0, left: 0, right: 0 },
          {
            opacity: chromeOpacity,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: spacing.sm,
            paddingTop: insets.top + 8,
            paddingBottom: spacing.xs,
          },
        ]}>
        <ChromeButton icon="close" accessibilityLabel="Close" onPress={() => handleClose()} />
        {positionLabel ? (
          <View accessible accessibilityLabel={`Look ${currentIndex + 1} of ${looks.length}`}>
            <AppText variant="metadata" style={{ color: CHROME_INK }}>{positionLabel}</AppText>
          </View>
        ) : (
          <View />
        )}
        <View style={{ flexDirection: 'row' }}>
          {currentLook.onToggleFavourite ? (
            <ChromeButton
              icon={currentLook.isFavourite ? 'bookmark-filled' : 'bookmark'}
              filled={currentLook.isFavourite}
              accessibilityLabel={currentLook.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
              onPress={currentLook.onToggleFavourite}
            />
          ) : null}
          {/* Ellipsis -- a secondary path to the lightweight preview sheet
              (swiping up reaches the same sheet). The footer below is the
              primary, one-tap "Outfit details" path -- DESIGN.md's
              "Bidirectional navigation" lists all three as equally valid
              entry points. */}
          <ChromeButton icon="more-horizontal" accessibilityLabel="More" onPress={() => { cancelHint(); setDetailVisible(true); }} />
        </View>
      </Animated.View>

      {/* C. Bottom controls -- a restrained footer, pinned above the real
          safe-area bottom inset (home indicator), ALWAYS present -- "Outfit
          details" is a permanent, one-tap action here, not conditional on
          whether this particular look happened to carry extra data. */}
      <Animated.View
        onLayout={handleFooterLayout}
        pointerEvents={chromeVisible ? 'box-none' : 'none'}
        style={[
          { position: 'absolute', bottom: 0, left: 0, right: 0 },
          { opacity: chromeOpacity, paddingBottom: insets.bottom + spacing.sm },
        ]}>
        {/* Project Swiss Round 3 visual-regression pass: the title/subtitle
            used to share one row with the "Outfit details" action, so a
            longer subtitle (e.g. "Thursday, Dec 17 · Planned · No closet
            match for 1 piece") truncated into nothing readable, and the
            action itself was metadata-sized/muted -- too faint to read as
            the primary one-tap path this footer is documented to be.
            Stacked rows: the info block gets its own full-width row (two
            lines for the subtitle instead of one truncated line), and
            "Outfit details" gets its own row in the ink colour, not muted. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View outfit details"
          onPress={() => { cancelHint(); handleOutfitDetails(); }}
          style={{
            gap: spacing.xs,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.sm,
          }}>
          <View style={{ gap: 1 }}>
            {footerTitle ? (
              <AppText variant="itemTitle" numberOfLines={1} style={{ color: CHROME_INK }}>
                {footerTitle}
              </AppText>
            ) : null}
            {footerSubtitle ? (
              <AppText variant="metadata" numberOfLines={2} style={{ color: CHROME_MUTED }}>
                {footerSubtitle}
              </AppText>
            ) : null}
          </View>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
            <AppText variant="label" style={{ color: CHROME_INK }}>Outfit details</AppText>
            <AppIcon name="chevron-right" color={CHROME_INK} size={14} />
          </View>
        </Pressable>
      </Animated.View>

      {detailVisible ? (
        <ImmersiveViewerDetailSheet
          detail={currentLook.detail}
          actions={currentLook.actions}
          onOutfitDetails={handleOutfitDetails}
          onClose={() => setDetailVisible(false)}
        />
      ) : null}
    </Animated.View>
  );
}
