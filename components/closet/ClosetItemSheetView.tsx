import { Image } from 'expo-image';

import { AppIcon } from '@/components/ui/app-icon';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, PanResponder, ScrollView, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { SCREEN_HEADER_SLOT_WIDTH } from '@/components/ui/screen-header';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { ClosetItemActionsSheet } from '@/components/closet/ClosetItemActionsSheet';
import { WardrobePropertyList } from '@/components/closet/wardrobe/WardrobePropertyList';
import { ClosetItemImmersiveViewer } from '@/components/closet/wardrobe/ClosetItemImmersiveViewer';
import { ItemWardrobesSheet } from '@/components/closet/ItemWardrobesSheet';
import { motion, radius, spacing, typography } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImagePicker } from '@/hooks/use-image-picker';
import { useWardrobes, type WardrobeCollection } from '@/hooks/use-wardrobes';
import { incrementClosetItemCounter } from '@/lib/closet-storage';
import { withCacheBust } from '@/lib/closet-item-images';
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
    const anchorImageUrl = item.sketchImageUrl ?? item.uploadedImageUrl ?? '';
    void incrementClosetItemCounter(id, 'anchorToOutfitCount');
    void closetService.recordAnchorUsed(id);
    onClose();
    // Defer navigation until after the modal close state update has flushed —
    // see the earlier version of this file for the full rationale (unchanged).
    setTimeout(() => {
      router.push({
        pathname: '/create-look',
        params: {
          closetItemId: id,
          closetItemTitle: item.title,
          closetItemImageUrl: anchorImageUrl,
          closetItemFitStatus: item.fitStatus,
        },
      });
    }, 50);
  }

  // Images available for the carousel — sketch first, then original photo.
  // Cache-busted by updatedAt: a regenerated sketch overwrites the same
  // storage path in place, so without this the carousel would keep
  // showing the stale cached bitmap for the (textually unchanged) uri
  // even immediately after a successful regeneration — see
  // lib/closet-item-images.ts's withCacheBust.
  const images: string[] = [
    withCacheBust(item?.sketchImageUrl ?? null, item?.updatedAt),
    withCacheBust(item?.uploadedImageUrl ?? null, item?.updatedAt),
  ].filter((u): u is string => Boolean(u));
  const [cellWidth, setCellWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);

  // Carousel pan — PanResponder, not a nested horizontal ScrollView, for
  // the same reason SaveToClosetForm.tsx's review-step carousel uses one:
  // a native ScrollView nested inside this screen's outer PressableScale
  // (which doubles as the tap-to-zoom trigger) is a JS-responder-vs-native
  // -gesture-recognizer conflict — a swipe could get read as a tap
  // (opening the zoom viewer mid-swipe) or silently eaten with no page
  // change (the real, reported bug: swiping to the second image instead
  // opened the immersive viewer). A pure-JS PanResponder negotiates
  // correctly against the outer PressableScale's own responder claim via
  // RN's standard termination-request protocol: it only asks to become
  // responder once a horizontal move clearly exceeds a vertical one
  // (dx>dy, |dx|>8), at which point the Pressable's pending press is
  // cleanly cancelled — never both a page change AND a zoom-open from the
  // same gesture. A move that never crosses that threshold (a genuine
  // tap) never takes responder-ship away from the Pressable at all, so
  // its onPress still fires normally.
  const carouselSlide = useRef(new Animated.Value(0)).current;
  const activeIndexRef = useRef(0);
  activeIndexRef.current = activeIndex;
  // A real, reported bug: PanResponder.create's callbacks are captured
  // ONCE, inside this useRef's initializer, on the first render -- cellWidth
  // was 0 at that point (onLayout hasn't fired yet), and a plain destructured
  // state variable referenced inside those frozen closures stays frozen at
  // that initial value forever, even once cellWidth becomes real. The spring
  // below always animated to `-next * cellWidth`, which was therefore always
  // `-next * 0 = 0` -- a swipe would visually drag and then always spring
  // back to page 0, no matter which page was actually swiped to. Mirrors the
  // existing activeIndexRef fix for the exact same pitfall.
  const cellWidthRef = useRef(0);
  cellWidthRef.current = cellWidth;
  const carouselPan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8,
      onPanResponderMove: (_, { dx }) => {
        carouselSlide.setValue(-activeIndexRef.current * cellWidthRef.current + dx);
      },
      onPanResponderRelease: (_, { dx, vx }) => {
        const threshold = cellWidthRef.current * 0.3;
        let next = activeIndexRef.current;
        if (dx < -threshold || vx < -0.5) next = Math.min(activeIndexRef.current + 1, images.length - 1);
        else if (dx > threshold || vx > 0.5) next = Math.max(activeIndexRef.current - 1, 0);
        setActiveIndex(next);
        Animated.spring(carouselSlide, { toValue: -next * cellWidthRef.current, useNativeDriver: true, overshootClamping: true }).start();
      },
    }),
  ).current;

  // Reset carousel position when item changes
  useEffect(() => {
    setActiveIndex(0);
    carouselSlide.setValue(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  // Re-sync the slide position once cellWidth is first measured (onLayout
  // fires after the initial render, when carouselSlide was still at its
  // 0-width-based position) or if it ever changes (orientation/font-scale).
  useEffect(() => {
    carouselSlide.setValue(-activeIndexRef.current * cellWidth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellWidth]);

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
              <View testID="item-detail-nav-row" style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: spacing.md }}>
                <View testID="item-detail-nav-close-slot" style={{ alignItems: 'center', justifyContent: 'center', width: SCREEN_HEADER_SLOT_WIDTH }}>
                  {!editor.isEditing ? (
                    <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel="Close" hitSlop={11} onPress={dismissAndClose}>
                      <AppIcon color={theme.colors.mutedText} name="close" size={22} />
                    </PressableScale>
                  ) : null}
                </View>
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.md }}>
                  {!editor.isEditing ? (
                    <>
                      <View testID="item-detail-nav-edit-slot" style={{ alignItems: 'center', justifyContent: 'center', width: SCREEN_HEADER_SLOT_WIDTH }}>
                        <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel="Edit item" hitSlop={12} onPress={() => editor.setIsEditing(true)}>
                          <AppIcon color={theme.colors.mutedText} name="pencil" size={20} />
                        </PressableScale>
                      </View>
                      <View testID="item-detail-nav-menu-slot" style={{ alignItems: 'center', justifyContent: 'center', width: SCREEN_HEADER_SLOT_WIDTH }}>
                        <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel="More actions" hitSlop={12} onPress={() => setMenuOpen(true)}>
                          <AppIcon color={theme.colors.mutedText} name="more-horizontal" size={18} />
                        </PressableScale>
                      </View>
                    </>
                  ) : (
                    <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={12} onPress={() => { editor.setIsEditing(false); editor.setError(null); submit.clearSketchError(); }}>
                      <AppText style={[typography.button, { color: theme.colors.mutedText }]}>Cancel</AppText>
                    </PressableScale>
                  )}
                </View>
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
                    {[item?.brand, item?.category].filter(Boolean).join(' · ')}
                  </AppText>
                ) : null}
              </View>

              {/* Item image -- `contain`, not `cover`: a generated sketch's real
                  aspect ratio (1:1 for footwear/accessories, 2:3 for garments)
                  rarely matches this box's fixed 3:4, and `cover` would silently
                  crop the item's own edges (e.g. a bag's handles) to fill it.
                  Not a PressableScale itself (tap-anywhere-to-zoom used to
                  conflict with the carousel's own swipe-to-change-image
                  gesture — a real reported bug) -- the dedicated "expand"
                  button below is the only way in, so swipe and zoom-open
                  are never negotiating for the same tap. */}
              <View
                onLayout={(e) => setCellWidth(e.nativeEvent.layout.width)}
                style={{
                  aspectRatio: 3 / 4,
                  backgroundColor: theme.colors.card,
                  borderRadius: radius.md,
                  overflow: 'hidden',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                {images.length > 0 && cellWidth > 0 ? (
                  <>
                    <View style={{ width: cellWidth, flex: 1, overflow: 'hidden' }} {...carouselPan.panHandlers}>
                      <Animated.View
                        style={{
                          flexDirection: 'row',
                          width: cellWidth * images.length,
                          height: '100%',
                          transform: [{ translateX: carouselSlide }],
                        }}>
                        {images.map((uri, i) => (
                          <Image key={i} contentFit="contain" source={{ uri }} style={{ width: cellWidth, height: '100%' }} />
                        ))}
                      </Animated.View>
                    </View>
                    <PressableScale
                      scaleOnPress={false}
                      accessibilityRole="button"
                      accessibilityLabel="View image full screen"
                      hitSlop={8}
                      onPress={() => setZoomViewerOpen(true)}
                      containerStyle={{ position: 'absolute', top: spacing.sm, right: spacing.sm }}
                      style={{ opacity: 0.5 }}>
                      <AppIcon color={theme.colors.text} name="expand" size={20} />
                    </PressableScale>
                    {images.length > 1 ? (
                      <View style={{ bottom: 10, flexDirection: 'row', gap: 5, position: 'absolute', alignSelf: 'center' }}>
                        {images.map((_, i) => (
                          <View
                            key={i}
                            style={{
                              backgroundColor: theme.colors.accent,
                              // Diameter/2 geometry for a 6pt dot, not a pill token.
                              borderRadius: 3,
                              height: 6,
                              width: 6,
                              opacity: i === activeIndex ? 0.9 : 0.35,
                            }}
                          />
                        ))}
                      </View>
                    ) : null}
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

              {/* Primary CTA */}
              {!editor.isEditing && !editor.confirmDelete ? (
                <View style={{ marginTop: spacing.md }}>
                  <PrimaryButton label="Build around this" onPress={handleAnchorToOutfit} />
                </View>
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
                  {/* Wardrobes (C02) — which wardrobes this piece belongs to.
                      View mode only; membership is not part of the edit form.
                      Opens the per-item membership sheet. */}
                  <PressableScale
                    scaleOnPress={false}
                    onPress={() => setWardrobesSheetOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Wardrobes"
                    style={{
                      alignItems: 'center',
                      borderTopColor: theme.colors.border,
                      borderTopWidth: 1,
                      flexDirection: 'row',
                      gap: spacing.sm,
                      marginTop: spacing.md,
                      paddingVertical: spacing.sm,
                    }}>
                    <AppText variant="label" tone="muted">Wardrobes</AppText>
                    <AppText variant="secondaryBody" style={{ flex: 1 }} numberOfLines={2}>
                      {itemWardrobes.length > 0
                        ? itemWardrobes.map((w) => w.name).join(', ')
                        : 'Not in any wardrobe'}
                    </AppText>
                    <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
                  </PressableScale>
                </View>
              )}
            </ScrollView>
          </Animated.View>
        </SafeAreaView>
      </SafeAreaProvider>

      {zoomViewerOpen && images[activeIndex] ? (
        <ClosetItemImmersiveViewer imageUrl={images[activeIndex]!} title={item?.title} onClose={() => setZoomViewerOpen(false)} />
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
