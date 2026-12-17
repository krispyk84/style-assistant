import { Image } from 'expo-image';

import { AppIcon } from '@/components/ui/app-icon';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, ScrollView, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import ReanimatedAnimated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { CompactNavBar } from '@/components/ui/compact-nav-bar';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { SCREEN_HEADER_SLOT_WIDTH } from '@/components/ui/screen-header';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { ClosetItemActionsSheet } from '@/components/closet/ClosetItemActionsSheet';
import { WardrobePropertyList } from '@/components/closet/wardrobe/WardrobePropertyList';
import { WearAndCareSection } from '@/components/closet/wardrobe/WearAndCareSection';
import { ClosetItemImmersiveViewer } from '@/components/closet/wardrobe/ClosetItemImmersiveViewer';
import { ItemWardrobesSheet } from '@/components/closet/ItemWardrobesSheet';
import { motion, radius, spacing, typography } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useCompactNav } from '@/hooks/use-compact-nav';
import { useImagePicker } from '@/hooks/use-image-picker';
import { buildItemImageSlides, ITEM_HERO_DEFAULT_ASPECT, resolveItemHeroAspectRatio } from './item-image-slides';
import { useWardrobes, type WardrobeCollection } from '@/hooks/use-wardrobes';
import { displayBrand } from '@/lib/brand-display';
import { buildAroundClosetItemRoute } from '@/lib/look-route';
import { incrementClosetItemCounter } from '@/lib/closet-storage';
import { toSentenceCase } from '@/lib/garment-display-name';
import { closetService } from '@/services/closet';
import { uploadsService } from '@/services/uploads';
import type { ClosetItem } from '@/types/closet';
import { useClosetItemEditor } from './useClosetItemEditor';
import { useClosetItemSubmit } from './useClosetItemSubmit';

// ── Closet Item Detail ───────────────────────────────────────────────────────
//
// DESIGN.md's wardrobe capture/detail redesign: a real, safe-area-aware
// full-screen presentation (not a rounded card that slides up under the
// Dynamic Island), a pinch-zoomable hero image, and the same grouped
// Essentials / Styling details / Personal details property-row system
// Add to Closet's review step uses — view, edit and the add-flow's review
// step read as one system, not three.

export type ClosetItemSheetViewProps = {
  item: ClosetItem | null;
  /** Opens straight into the edit form instead of the read-only view — used right after creating a new item (e.g. a paired item) so there's no dead-end read-only screen with nothing to do. */
  startInEditMode?: boolean;
  onClose: () => void;
  onSaved: (item: ClosetItem) => void;
  onDeleted: (id: string) => void;
  onRestore: (item: ClosetItem) => void;
};

// ── Component ──────────────────────────────────────────────────────────────────

export function ClosetItemSheetView({ item, startInEditMode, onClose, onSaved, onDeleted, onRestore }: ClosetItemSheetViewProps) {
  const { theme } = useTheme();
  const router = useRouter();

  // Presented through RN's core Modal, which opens its own native window on
  // iOS — same reason the Immersive Outfit Viewer and Add to Closet both
  // need a nested SafeAreaProvider for useSafeAreaInsets (read by
  // SafeAreaView below) to return real insets for THIS presentation.
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(backdropOpacity, { toValue: 1, duration: motion.duration.crossfade, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dismissAndClose() {
    Animated.timing(backdropOpacity, { toValue: 0, duration: motion.duration.crossfade, useNativeDriver: true }).start(() => onClose());
  }

  const picker = useImagePicker();
  const [isReplacingPhoto, setIsReplacingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [zoomViewerOpen, setZoomViewerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Wardrobes (C02) — which wardrobes this piece belongs to, for the
  // view-mode row below. Reloaded when the item changes and when the
  // membership sheet closes, since membership may have changed there.
  const { getWardrobesForItem } = useWardrobes();
  const [itemWardrobes, setItemWardrobes] = useState<WardrobeCollection[]>([]);
  const [wardrobesSheetOpen, setWardrobesSheetOpen] = useState(false);
  const itemId = item?.id;
  useEffect(() => {
    if (!itemId) {
      setItemWardrobes([]);
      return;
    }
    let cancelled = false;
    void getWardrobesForItem(itemId)
      .then((found) => { if (!cancelled) setItemWardrobes(found); })
      .catch(() => { if (!cancelled) setItemWardrobes([]); });
    return () => { cancelled = true; };
  }, [itemId, wardrobesSheetOpen, getWardrobesForItem]);

  async function handleReplacePhoto() {
    const picked = await picker.pickFromLibrary();
    if (!picked || !item) return;
    setIsReplacingPhoto(true);
    setPhotoError(null);
    try {
      const uploadResult = await uploadsService.uploadImage({ image: picked, category: 'anchor-item' });
      if (!uploadResult.success || !uploadResult.data) {
        setPhotoError('Upload failed. Try again.');
        return;
      }
      const updateResult = await closetService.updateItem({ id: item.id, uploadedImageUrl: uploadResult.data.publicUrl });
      if (updateResult.success && updateResult.data) {
        onSaved(updateResult.data);
      } else {
        setPhotoError('Could not save photo. Try again.');
      }
    } catch {
      setPhotoError('Upload failed. Try again.');
    } finally {
      setIsReplacingPhoto(false);
    }
  }

  const editor = useClosetItemEditor({ item, startInEditMode });
  const submit = useClosetItemSubmit({
    item,
    setError: editor.setError,
    setIsEditing: editor.setIsEditing,
    onSaved,
    onDeleted,
    onRestore,
  });

  function handleAnchorToOutfit() {
    if (!item) return;
    const id = item.id;
    void incrementClosetItemCounter(id, 'anchorToOutfitCount');
    void closetService.recordAnchorUsed(id);
    onClose();
    // Defer navigation until after the modal close state update has flushed —
    // see the earlier version of this file for the full rationale (unchanged).
    setTimeout(() => {
      router.push(buildAroundClosetItemRoute(item));
    }, 50);
  }

  // Images available for the carousel — sketch first, then original photo,
  // each carrying its provenance label (Package 04 — #40). Cache-busting
  // the illustration by updatedAt (so a regenerated sketch never shows a
  // stale cached bitmap for the textually-unchanged uri) now lives inside
  // buildItemImageSlides itself — see item-image-slides.ts.
  const slides = buildItemImageSlides(item);
  const [cellWidth, setCellWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  // #40 (P2): the frame follows the first image's real proportions
  // (clamped 3:4 … 1:1) so a square image no longer floats in empty space.
  const [heroAspect, setHeroAspect] = useState(ITEM_HERO_DEFAULT_ASPECT);
  const firstSlideUri = slides[0]?.uri ?? null;

  // Carousel swipe — react-native-gesture-handler's Gesture.Pan, not a
  // plain-JS PanResponder. This view sits inside the screen's outer
  // vertical ScrollView, and a bare PanResponder's JS-side responder
  // negotiation reliably lost to that ScrollView's own native pan
  // gesture recognizer — the real, twice-confirmed-on-device bug (a
  // closure-freezing fix to cellWidth alone still didn't make swiping
  // change pages, because the PanResponder's move/release handlers often
  // never fired at all once the enclosing ScrollView's native recognizer
  // had already claimed the touch). Gesture.Pan negotiates against a
  // sibling/ancestor ScrollView correctly because it's a native-level
  // gesture recognizer, not a JS one — the same mechanism
  // zoomable-image.tsx already relies on. `activeOffsetX`/`failOffsetY`
  // make it claim the gesture only once a drag is clearly horizontal,
  // ceding a vertical drag to the outer ScrollView immediately.
  const carouselTranslate = useSharedValue(0);

  // Recreated via useMemo (not useRef) specifically so its onUpdate/onEnd
  // worklets always close over the CURRENT activeIndex/cellWidth — a
  // useRef-memoized PanResponder/gesture freezes whatever values were in
  // scope on first render forever, which was the exact cellWidth-stuck-
  // at-0 bug this screen already shipped once.
  const panGesture = useMemo(() => {
    return Gesture.Pan()
      .enabled(slides.length > 1 && cellWidth > 0)
      .activeOffsetX([-10, 10])
      .failOffsetY([-12, 12])
      .onUpdate((e) => {
        carouselTranslate.value = -activeIndex * cellWidth + e.translationX;
      })
      .onEnd((e) => {
        let next = activeIndex;
        if (e.translationX < -motion.swipeCommitThreshold || e.velocityX < -500) {
          next = Math.min(activeIndex + 1, slides.length - 1);
        } else if (e.translationX > motion.swipeCommitThreshold || e.velocityX > 500) {
          next = Math.max(activeIndex - 1, 0);
        }
        carouselTranslate.value = withSpring(-next * cellWidth, motion.spring.standard);
        if (next !== activeIndex) runOnJS(setActiveIndex)(next);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, cellWidth, slides.length]);

  const carouselAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: carouselTranslate.value }],
  }));

  // Reset carousel position when item changes
  useEffect(() => {
    setActiveIndex(0);
    carouselTranslate.value = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  // Re-sync the slide position once cellWidth is first measured (onLayout
  // fires after the initial render, when carouselTranslate was still at
  // its 0-width-based position) or if it ever changes (orientation/font-scale).
  useEffect(() => {
    carouselTranslate.value = -activeIndex * cellWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellWidth]);

  // Re-measure the hero frame when the lead image changes (another item, a
  // new sketch) — #40 (P2).
  useEffect(() => { setHeroAspect(ITEM_HERO_DEFAULT_ASPECT); }, [firstSlideUri]);
  const activeSlide = slides[Math.min(activeIndex, Math.max(0, slides.length - 1))] ?? null;

  // Compact persistent navigation (Project Swiss Package 01 — #38). The nav
  // row scrolls with the record as before; once it has left the viewport
  // (deep in the metadata, or a long edit form) the shared CompactNavBar
  // fades in carrying the SAME controls — Close / Edit / More actions, or
  // Cancel while editing — and never the garment title: the separation
  // between navigation controls and the title is a binding do-not-touch
  // (DNT-R4). The ScrollView's contentContainer adds `spacing.sm` above the
  // measured nav row.
  const compactNav = useCompactNav({ contentTopOffset: spacing.sm });

  // The nav row's controls, rendered inline at the top of the record and
  // again inside the compact bar. Slot geometry is identical in both; only
  // the inline copy carries the testIDs (one element per id).
  // #39 (Project Swiss Package 05): the nav glyphs render in the full text
  // colour, not muted — Close / Edit / More are the record's primary
  // navigation and read as faint at mutedText. One glyph size (20pt) for
  // the three, so no control looks more or less important than its
  // neighbours. Slot geometry and the title's separate row are unchanged
  // (DNT-R4: navigation controls and the garment title stay separate).
  const navIconColor = theme.colors.text;
  function renderNavControls(placement: 'inline' | 'compact') {
    const inline = placement === 'inline';
    return (
      <>
        <View testID={inline ? 'item-detail-nav-close-slot' : undefined} style={{ alignItems: 'center', justifyContent: 'center', width: SCREEN_HEADER_SLOT_WIDTH }}>
          {!editor.isEditing ? (
            <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel="Close" hitSlop={11} onPress={dismissAndClose}>
              <AppIcon color={navIconColor} name="close" size={22} />
            </PressableScale>
          ) : null}
        </View>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.md }}>
          {!editor.isEditing ? (
            <>
              <View testID={inline ? 'item-detail-nav-edit-slot' : undefined} style={{ alignItems: 'center', justifyContent: 'center', width: SCREEN_HEADER_SLOT_WIDTH }}>
                <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel="Edit item" hitSlop={12} onPress={() => editor.setIsEditing(true)}>
                  <AppIcon color={navIconColor} name="pencil" size={20} />
                </PressableScale>
              </View>
              <View testID={inline ? 'item-detail-nav-menu-slot' : undefined} style={{ alignItems: 'center', justifyContent: 'center', width: SCREEN_HEADER_SLOT_WIDTH }}>
                <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel="More actions" hitSlop={12} onPress={() => setMenuOpen(true)}>
                  <AppIcon color={navIconColor} name="more-horizontal" size={20} />
                </PressableScale>
              </View>
            </>
          ) : (
            <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={12} onPress={() => { editor.setIsEditing(false); editor.setError(null); submit.clearSketchError(); }}>
              <AppText style={[typography.button, { color: navIconColor }]}>Cancel</AppText>
            </PressableScale>
          )}
        </View>
      </>
    );
  }

  const actionRowStyle = {
    alignItems: 'center' as const,
    flexDirection: 'row' as const,
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  };

  return (
    <Modal animationType="slide" transparent={false} visible onRequestClose={dismissAndClose}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'left', 'right', 'bottom']}>
          <Animated.View style={{ flex: 1, opacity: backdropOpacity }}>
            <ScrollView
              bounces={false}
              onScroll={compactNav.onScroll}
              scrollEventThrottle={16}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl }}>

              {/* Navigation row — fixed slots only, and no title in this row:
                  the garment title lives in its own heading below, so its
                  length can never move a control. Previously title and
                  controls shared one `space-between` row and the title's
                  intrinsic width pushed edit/delete/close toward the edge
                  on long names. Left slot is the modal's Close control
                  (this is a full-screen Modal, not a stack push, so Close
                  — not Back — is the right dismissal); right slots are
                  Edit + the contextual menu. Slot widths reuse
                  ScreenHeader's 44pt geometry; the 44pt touch targets
                  come from hitSlop, not from growing the row. */}
              <View testID="item-detail-nav-row" onLayout={compactNav.onHeaderLayout} style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: spacing.md }}>
                {renderNavControls('inline')}
              </View>

              {/* Editorial heading — the garment's own title, beneath the
                  nav row so it wraps naturally at any length instead of
                  competing with the controls for horizontal space.
                  Sentence-cased for display only; the stored item title
                  is never modified. Brand · category is concise supporting
                  metadata (the same values are therefore not repeated as
                  rows in the read-only Essentials section). */}
              <View style={{ gap: spacing.xs, paddingBottom: spacing.lg }}>
                <AppText variant="subheading" testID="item-detail-title">
                  {editor.isEditing ? 'Edit item' : toSentenceCase(item?.title || 'Item')}
                </AppText>
                {!editor.isEditing && (item?.brand || item?.category) ? (
                  <AppText variant="metadata" tone="muted" testID="item-detail-metadata">
                    {/* Brand shown in its canonical display form (#36 code
                        side — a known misspelling reads correctly); the
                        stored brand is untouched and edit mode shows it raw. */}
                    {[displayBrand(item?.brand), item?.category].filter(Boolean).join(' · ')}
                  </AppText>
                ) : null}
              </View>

              {/* Item image -- `contain`, not `cover`: a generated sketch's real
                  aspect ratio rarely matches a fixed frame, and `cover` would
                  silently crop the item's own edges (e.g. a bag's handles) to
                  fill it. The frame itself follows the first image's real
                  proportions, clamped 3:4 … 1:1 (#40 — no oversized empty
                  band around a square image); nothing is overlaid on the
                  image itself -- the page indicator sits in the provenance
                  row beneath it. Not a PressableScale itself (tap-anywhere-
                  to-zoom used to conflict with the carousel's own swipe-to-
                  change-image gesture -- a real reported bug) -- the
                  dedicated "expand" button below is the only way in, so
                  swipe and zoom-open are never negotiating for the same
                  tap. */}
              <View
                onLayout={(e) => setCellWidth(e.nativeEvent.layout.width)}
                style={{
                  aspectRatio: slides.length > 0 ? heroAspect : ITEM_HERO_DEFAULT_ASPECT,
                  backgroundColor: theme.colors.card,
                  borderRadius: radius.md,
                  overflow: 'hidden',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                {slides.length > 0 && cellWidth > 0 ? (
                  <>
                    <GestureDetector gesture={panGesture}>
                      <View style={{ width: cellWidth, flex: 1, overflow: 'hidden' }}>
                        <ReanimatedAnimated.View
                          style={[
                            { flexDirection: 'row', width: cellWidth * slides.length, height: '100%' },
                            carouselAnimatedStyle,
                          ]}>
                          {slides.map((slide, i) => (
                            <Image
                              key={slide.kind}
                              contentFit="contain"
                              source={{ uri: slide.uri }}
                              accessibilityLabel={slide.label}
                              onLoad={i === 0 ? (e) => setHeroAspect(resolveItemHeroAspectRatio(e.source?.width, e.source?.height)) : undefined}
                              style={{ width: cellWidth, height: '100%' }}
                            />
                          ))}
                        </ReanimatedAnimated.View>
                      </View>
                    </GestureDetector>
                    <PressableScale
                      scaleOnPress={false}
                      accessibilityRole="button"
                      accessibilityLabel={activeSlide ? `View ${activeSlide.label.toLowerCase()} full screen` : 'View image full screen'}
                      hitSlop={8}
                      onPress={() => setZoomViewerOpen(true)}
                      containerStyle={{ position: 'absolute', top: spacing.sm, right: spacing.sm }}
                      style={{ opacity: 0.5 }}>
                      <AppIcon color={theme.colors.text} name="expand" size={20} />
                    </PressableScale>
                  </>
                ) : item?.sketchStatus === 'pending' ? (
                  <View style={{ alignItems: 'center', gap: spacing.sm }}>
                    <VestureOrbit size="small" accessibilityLabel="Generating sketch" />
                    <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>Sketch generating…</AppText>
                  </View>
                ) : item?.sketchStatus === 'failed' && !item?.uploadedImageUrl ? (
                  <PressableScale onPress={() => void handleReplacePhoto()} accessibilityRole="button" accessibilityLabel="Add a photo instead" style={{ alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xl }}>
                    <AppIcon color={theme.colors.subtleText} name={isReplacingPhoto ? 'upload' : 'warning'} size={32} />
                    <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>
                      {isReplacingPhoto ? 'Uploading…' : "Sketch couldn't be generated — tap to add a photo instead"}
                    </AppText>
                  </PressableScale>
                ) : (
                  <PressableScale onPress={() => void handleReplacePhoto()} accessibilityRole="button" accessibilityLabel="Add a photo" style={{ alignItems: 'center', gap: spacing.sm }}>
                    <AppIcon color={theme.colors.subtleText} name={isReplacingPhoto ? 'upload' : 'camera'} size={32} />
                    <AppText variant="metadata" tone="muted">
                      {isReplacingPhoto ? 'Uploading…' : 'Tap to add photo'}
                    </AppText>
                  </PressableScale>
                )}
              </View>

              {/* Image provenance (#40): which image is shown — the
                  Illustration or the Original reference — plus the page
                  indicator, beneath the frame rather than floating over the
                  image. Text first; the dots are secondary. */}
              {activeSlide ? (
                <View
                  testID="item-image-provenance"
                  style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingTop: spacing.xs }}>
                  <AppText variant="caption" tone="muted" testID="item-image-provenance-label">
                    {activeSlide.label}
                  </AppText>
                  {slides.length > 1 ? (
                    <View
                      accessible
                      accessibilityLabel={`Image ${activeIndex + 1} of ${slides.length}`}
                      style={{ flexDirection: 'row', gap: 5 }}>
                      {slides.map((slide, i) => (
                        <View
                          key={slide.kind}
                          style={{
                            backgroundColor: theme.colors.accent,
                            // Diameter/2 geometry for a 7pt dot, not a pill token.
                            // Round 3: nudged from 6pt/0.35 inactive — a touch
                            // more visible without adding real clutter.
                            borderRadius: 3.5,
                            height: 7,
                            width: 7,
                            opacity: i === activeIndex ? 0.9 : 0.45,
                          }}
                        />
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* Primary CTA */}
              {!editor.isEditing && !editor.confirmDelete ? (
                <View style={{ marginTop: spacing.md }}>
                  <PrimaryButton label="Build around this" onPress={handleAnchorToOutfit} />
                </View>
              ) : null}

              {/* Wardrobes (C02) — which wardrobes this piece belongs to.
                  #41 (Project Swiss Package 05): directly beneath the primary
                  action rather than at the very bottom of the metadata, so
                  membership is reachable without scrolling the whole record.
                  View mode only; membership is not part of the edit form.
                  Opens the per-item membership sheet (Package 02's
                  temporary-selection model, unchanged). */}
              {!editor.isEditing && !editor.confirmDelete ? (
                <PressableScale
                  scaleOnPress={false}
                  onPress={() => setWardrobesSheetOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Wardrobes"
                  testID="item-detail-wardrobes-row"
                  style={{
                    alignItems: 'center',
                    borderBottomColor: theme.colors.border,
                    borderBottomWidth: 1,
                    flexDirection: 'row',
                    gap: spacing.sm,
                    marginTop: spacing.md,
                    minHeight: 48,
                    paddingVertical: spacing.sm,
                  }}>
                  <AppText variant="secondaryBody" tone="muted">Wardrobes</AppText>
                  {/* #42: the closet is everything owned; wardrobes are
                      curated groups inside it — never "Not in any wardrobe". */}
                  <AppText variant="secondaryBody" style={{ flex: 1, textAlign: 'right' }} numberOfLines={2}>
                    {itemWardrobes.length > 0
                      ? itemWardrobes.map((w) => w.name).join(', ')
                      : 'Only in your closet'}
                  </AppText>
                  <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
                </PressableScale>
              ) : null}

              {/* Delete confirmation */}
              {editor.confirmDelete ? (
                <View style={{ gap: spacing.md, marginTop: spacing.lg }}>
                  <View style={{ gap: spacing.xs }}>
                    <AppText variant="itemTitle" style={{ color: theme.colors.danger }}>Remove from closet?</AppText>
                    <AppText variant="secondaryBody" tone="muted">
                      This will permanently delete &quot;{item?.title}&quot; from your wardrobe.
                    </AppText>
                  </View>
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <PrimaryButton label="Cancel" onPress={() => editor.setConfirmDelete(false)} variant="secondary" containerStyle={{ flex: 1 }} />
                    <PrimaryButton
                      label="Remove"
                      onPress={() => submit.handleDelete()}
                      variant="danger"
                      containerStyle={{ flex: 1 }}
                    />
                  </View>
                </View>

              ) : editor.isEditing ? (
                /* Edit mode — full metadata form */
                <View style={{ marginTop: spacing.lg }}>
                  <View style={{ gap: 2, marginBottom: spacing.md }}>
                    {/* The disabled dim lives on containerStyle, never in
                        style: the inner node's opacity is `undefined` while
                        disabled (PressableScale), which swallows a dim
                        placed in style (02C). */}
                    <PressableScale
                      scaleOnPress={false}
                      onPress={() => void handleReplacePhoto()}
                      disabled={isReplacingPhoto}
                      accessibilityRole="button"
                      accessibilityLabel={item?.uploadedImageUrl ? 'Replace photo' : 'Add photo'}
                      containerStyle={{ opacity: isReplacingPhoto ? motion.press.opacityDisabled : 1 }}
                      style={actionRowStyle}>
                      <AppIcon color={theme.colors.accent} name="camera" size={16} />
                      <AppText variant="label" style={{ color: theme.colors.accent }}>
                        {isReplacingPhoto ? 'Uploading photo…' : item?.uploadedImageUrl ? 'Replace photo' : 'Add photo'}
                      </AppText>
                    </PressableScale>
                    {photoError ? <AppText variant="metadata" style={{ color: theme.colors.danger }}>{photoError}</AppText> : null}

                    <PressableScale
                      scaleOnPress={false}
                      onPress={() => void editor.handleAIAutofill()}
                      disabled={editor.isAnalyzing || !(item?.uploadedImageUrl || item?.sketchImageUrl)}
                      accessibilityRole="button"
                      accessibilityLabel="Re-run AI autofill"
                      containerStyle={{ opacity: editor.isAnalyzing || !(item?.uploadedImageUrl || item?.sketchImageUrl) ? motion.press.opacityDisabled : 1 }}
                      style={actionRowStyle}>
                      <AppIcon color={theme.colors.accent} name="sparkles" size={16} />
                      <AppText variant="label" style={{ color: theme.colors.accent }}>
                        {editor.isAnalyzing ? 'Analyzing image…' : 'Re-run AI autofill'}
                      </AppText>
                    </PressableScale>
                    {!(item?.uploadedImageUrl || item?.sketchImageUrl) ? (
                      <AppText variant="metadata" tone="muted">Add a photo to enable AI autofill</AppText>
                    ) : null}

                    <PressableScale
                      scaleOnPress={false}
                      onPress={() => void submit.handleGenerateSketch(editor.getFields())}
                      disabled={submit.isGeneratingSketch || !item?.uploadedImageUrl}
                      accessibilityRole="button"
                      accessibilityLabel={item?.sketchImageUrl ? 'Regenerate sketch' : 'Generate sketch'}
                      containerStyle={{ opacity: submit.isGeneratingSketch || !item?.uploadedImageUrl ? motion.press.opacityDisabled : 1 }}
                      style={actionRowStyle}>
                      <AppIcon color={theme.colors.accent} name="magic-wand" size={16} />
                      <AppText variant="label" style={{ color: theme.colors.accent }}>
                        {submit.isGeneratingSketch ? 'Generating sketch…' : item?.sketchImageUrl ? 'Regenerate sketch' : 'Generate sketch'}
                      </AppText>
                    </PressableScale>
                    {submit.sketchError ? <AppText variant="metadata" style={{ color: theme.colors.danger }}>{submit.sketchError}</AppText> : null}
                  </View>

                  <WardrobePropertyList
                    fields={{
                      title: editor.title, brand: editor.brand, size: editor.size, category: editor.category,
                      subcategory: editor.subcategory, primaryColor: editor.primaryColor, material: editor.material,
                      notes: editor.notes, colorFamily: editor.colorFamily, silhouette: editor.silhouette,
                      fitStatus: editor.fitStatus, formality: editor.formality, weight: editor.weight,
                      pattern: editor.pattern, season: editor.season, lensShape: editor.lensShape, frameColor: editor.frameColor,
                    }}
                    setters={{
                      setTitle: editor.setTitle, setBrand: editor.setBrand, setSize: editor.setSize, setCategory: editor.setCategory,
                      setSubcategory: editor.setSubcategory, setPrimaryColor: editor.setPrimaryColor, setMaterial: editor.setMaterial,
                      setNotes: editor.setNotes, setColorFamily: editor.setColorFamily, setSilhouette: editor.setSilhouette,
                      setFitStatus: editor.setFitStatus, setFormality: editor.setFormality, setWeight: editor.setWeight,
                      setPattern: editor.setPattern, setSeason: editor.setSeason, setLensShape: editor.setLensShape,
                      setFrameColor: editor.setFrameColor,
                    }}
                  />

                  {editor.error ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger, marginTop: spacing.md }}>{editor.error}</AppText> : null}
                  <View style={{ marginTop: spacing.lg }}>
                    <PrimaryButton
                      label={submit.isSaving ? 'Saving…' : 'Save changes'}
                      onPress={() => void submit.handleSave(editor.getFields())}
                      disabled={submit.isSaving || !editor.title.trim()}
                    />
                  </View>
                </View>

              ) : (
                /* View mode — grouped metadata */
                <View style={{ marginTop: spacing.lg }}>
                  <WardrobePropertyList
                    fields={{
                      title: item?.title ?? '', brand: item?.brand ?? '', size: item?.size ?? '', category: item?.category ?? '',
                      subcategory: item?.subcategory ?? '', primaryColor: item?.primaryColor ?? '', material: item?.material ?? '',
                      notes: item?.notes ?? '', colorFamily: item?.colorFamily ?? undefined, silhouette: item?.silhouette ?? undefined,
                      fitStatus: item?.fitStatus ?? undefined, formality: item?.formality ?? undefined, weight: item?.weight ?? undefined,
                      pattern: item?.pattern ?? undefined, season: item?.season ?? undefined,
                      lensShape: item?.lensShape ?? undefined, frameColor: item?.frameColor ?? undefined,
                    }}
                  />
                  {item ? <WearAndCareSection item={item} /> : null}
                </View>
              )}
            </ScrollView>

            {/* Compact persistent navigation (#38) — controls only, no title.
                Inside the SafeAreaView's padded box, so no extra top inset. */}
            <CompactNavBar visible={compactNav.visible} testID="item-detail-compact-nav">
              <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', justifyContent: 'space-between' }}>
                {renderNavControls('compact')}
              </View>
            </CompactNavBar>
          </Animated.View>
        </SafeAreaView>
      </SafeAreaProvider>

      {zoomViewerOpen && activeSlide ? (
        <ClosetItemImmersiveViewer imageUrl={activeSlide.uri} title={item?.title} onClose={() => setZoomViewerOpen(false)} />
      ) : null}

      {wardrobesSheetOpen && item ? (
        <ItemWardrobesSheet
          itemId={item.id}
          itemTitle={item.title}
          onClose={() => setWardrobesSheetOpen(false)}
        />
      ) : null}

      {/* Contextual menu — Delete lives here, not as a bare trash icon in
          the header (Week's ellipsis-menu precedent: a destructive action
          one deliberate tap away, not visually dominant). Choosing it
          opens the same inline delete confirmation below; the action
          itself runs deferred from the sheet's onDismissed, so no second
          presentation opens over a leaving sheet. */}
      {menuOpen && item ? (
        <ClosetItemActionsSheet
          title={toSentenceCase(item.title)}
          actions={[
            { key: 'delete', label: 'Remove from closet', icon: 'trash', destructive: true, onPress: () => editor.setConfirmDelete(true) },
          ]}
          onClose={() => setMenuOpen(false)}
        />
      ) : null}
    </Modal>
  );
}
