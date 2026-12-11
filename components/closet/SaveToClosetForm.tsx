import { Image } from 'expo-image';

import { AppIcon } from '@/components/ui/app-icon';
import { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, ScrollView, TextInput, View } from 'react-native';

import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { WardrobePropertyList } from '@/components/closet/wardrobe/WardrobePropertyList';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import {
  type ClosetItemColorFamily,
  type ClosetItemFitStatus,
  type ClosetItemFrameColor,
  type ClosetItemLensShape,
  type ClosetItemSilhouette,
} from '@/types/closet';
import type { UploadedImageAsset } from '@/types/media';
import type { ClosetFormFields } from './closet-form-mappers';

// ── Add to closet — item-first capture, review, save ────────────────────────
//
// DESIGN.md's wardrobe capture redesign: capture (Library / Camera / Link)
// -> review (image first, grouped editorial property rows) -> save, never a
// form-first scroll of equally-weighted fields. See WardrobePropertyList for
// the shared Essentials / Styling details / Personal details grouping this
// shares with Closet Item Detail.

export type SaveToClosetFormProps = {
  /** Mirrors the container's own Modal visibility — resets this form's local "manual entry" choice once the sheet closes, so a later add starts fresh at the capture step. */
  visible: boolean;
  // Image area
  displayImageUri: string | null;
  cellWidth: number;
  onImageLayout: (width: number) => void;
  hasBothImages: boolean;
  sketchImageUrl: string | null;
  isUploadingImage: boolean;
  uploadProgress: number;
  uploadError: string | null;
  /** True when a local image has been picked but no successful upload exists yet. */
  isOriginalPhotoPending: boolean;
  onRetryUpload: () => void;
  isPicking: boolean;
  isPickingLibrary: boolean;
  isPickingCamera: boolean;
  /** When set, the picker buttons and trash are suppressed (pre-supplied image). */
  uploadedImageProp: UploadedImageAsset | null | undefined;
  loadingContext: boolean | undefined;

  // Queue
  isInQueue: boolean;
  currentQueueIndex: number;
  queueTotal: number;

  // Async / error states
  isAnalyzing: boolean;
  isSaving: boolean;
  isGeneratingSketch: boolean;
  sketchTranslateX: Animated.Value;
  sketchError: string | null;
  saveError: string | null;

  // Form fields
  fields: ClosetFormFields;
  setTitle: (v: string) => void;
  setBrand: (v: string) => void;
  setSize: (v: string) => void;
  setCategory: (v: string) => void;
  setSubcategory: (v: string) => void;
  setPrimaryColor: (v: string) => void;
  setMaterial: (v: string) => void;
  setNotes: (v: string) => void;
  setColorFamily: (v: ClosetItemColorFamily | undefined) => void;
  setSilhouette: (v: ClosetItemSilhouette | undefined) => void;
  setFitStatus: (v: ClosetItemFitStatus | undefined) => void;
  setFormality: (v: string | undefined) => void;
  setWeight: (v: string | undefined) => void;
  setPattern: (v: string | undefined) => void;
  setSeason: (v: string | undefined) => void;
  setLensShape: (v: ClosetItemLensShape | undefined) => void;
  setFrameColor: (v: ClosetItemFrameColor | undefined) => void;

  // Handlers
  onPickFromLibrary: () => void;
  onCapturePhoto: () => void;
  onReset: () => void;
  onAIAutofill: () => void;
  onGenerateSketch: () => void;
  onSave: () => void;
  onClose: () => void;

  // Product URL import
  isUrlInputVisible: boolean;
  setIsUrlInputVisible: (v: boolean) => void;
  productUrl: string;
  setProductUrl: (v: string) => void;
  isImportingFromUrl: boolean;
  importUrlError: string | null;
  /** Non-fatal: fields imported but no photo came with it. Shown above the Library/Camera/Link rows, which re-appear in this case since there's still no image. */
  photoWarning: string | null;
  onImportFromUrl: () => void;
  /** Routes to the fragrance capture path instead — a real row, not a floating link (shown only in the capture state, alongside Library/Camera/Link). */
  onSwitchToFragrance: () => void;
};

// The product-URL field is a bare RN TextInput (the shared TextInput is
// single-line shaped; this one is a plain underline field) — its text still
// comes from the role table, the same pattern the shared TextInput uses.
const URL_INPUT_TEXT = textRoleStyle('body');

// ── View ──────────────────────────────────────────────────────────────────────

export function SaveToClosetForm({
  visible,
  displayImageUri,
  cellWidth,
  onImageLayout,
  hasBothImages,
  sketchImageUrl,
  isUploadingImage,
  uploadProgress,
  uploadError,
  isOriginalPhotoPending,
  onRetryUpload,
  isPicking,
  isPickingLibrary,
  isPickingCamera,
  uploadedImageProp,
  loadingContext,
  isInQueue,
  currentQueueIndex,
  queueTotal,
  isAnalyzing,
  isSaving,
  isGeneratingSketch,
  sketchTranslateX,
  sketchError,
  saveError,
  fields,
  setTitle,
  setBrand,
  setSize,
  setCategory,
  setSubcategory,
  setPrimaryColor,
  setMaterial,
  setNotes,
  setColorFamily,
  setSilhouette,
  setFitStatus,
  setFormality,
  setWeight,
  setPattern,
  setSeason,
  setLensShape,
  setFrameColor,
  onPickFromLibrary,
  onCapturePhoto,
  onReset,
  onAIAutofill,
  onGenerateSketch,
  onSave,
  onClose,
  isUrlInputVisible,
  setIsUrlInputVisible,
  productUrl,
  setProductUrl,
  isImportingFromUrl,
  importUrlError,
  photoWarning,
  onImportFromUrl,
  onSwitchToFragrance,
}: SaveToClosetFormProps) {
  const { theme } = useTheme();

  // Two-image carousel — PanResponder instead of nested horizontal ScrollView.
  // A nested horizontal ScrollView inside a vertical ScrollView causes gesture
  // responder conflicts on iOS: the outer vertical ScrollView claims the touch
  // before the inner horizontal one can respond, requiring multiple swipe attempts.
  // PanResponder claims the gesture only when dx clearly exceeds dy, letting
  // the outer vertical ScrollView handle everything else normally.
  const carouselSlide = useRef(new Animated.Value(0)).current;
  const carouselIndex = useRef(0);
  const carouselPan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) =>
        Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8,
      onPanResponderMove: (_, { dx }) => {
        const base = carouselIndex.current === 0 ? 0 : -cellWidth;
        carouselSlide.setValue(base + dx);
      },
      onPanResponderRelease: (_, { dx, vx }) => {
        const threshold = cellWidth * 0.3;
        const goNext = carouselIndex.current === 0 && (dx < -threshold || vx < -0.5);
        const goPrev = carouselIndex.current === 1 && (dx > threshold || vx > 0.5);
        if (goNext) {
          carouselIndex.current = 1;
          Animated.spring(carouselSlide, { toValue: -cellWidth, useNativeDriver: true, overshootClamping: true }).start();
        } else if (goPrev) {
          carouselIndex.current = 0;
          Animated.spring(carouselSlide, { toValue: 0, useNativeDriver: true, overshootClamping: true }).start();
        } else {
          Animated.spring(carouselSlide, { toValue: carouselIndex.current === 0 ? 0 : -cellWidth, useNativeDriver: true, overshootClamping: true }).start();
        }
      },
    })
  ).current;

  // Reset carousel to first slide whenever a new sketch appears
  const prevSketchUrl = useRef<string | null>(null);
  if (sketchImageUrl !== prevSketchUrl.current) {
    prevSketchUrl.current = sketchImageUrl;
    carouselIndex.current = 0;
    carouselSlide.setValue(0);
  }

  // "Manual entry if needed" (Part I.2) — reaches the review step and its
  // property rows without a photo at all, same as the prior form's always-
  // visible field list did. The hero area then shows a plain "Add a photo"
  // placeholder instead of an image, still reachable to add one later.
  const [manualEntry, setManualEntry] = useState(false);
  const showReview = Boolean(displayImageUri) || manualEntry;

  useEffect(() => {
    if (!visible) setManualEntry(false);
  }, [visible]);

  const captureRowStyle = {
    alignItems: 'center' as const,
    borderBottomColor: theme.colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row' as const,
    gap: spacing.md,
    paddingVertical: spacing.md,
  };

  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      bounces={false}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: 160 }}>

      {/* Header */}
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: spacing.lg }}>
        <AppText variant="subheading">
          {isInQueue ? `Item ${currentQueueIndex} of ${queueTotal}` : showReview ? 'Review item' : 'Add to closet'}
        </AppText>
        <PressableScale accessibilityLabel="Close" accessibilityRole="button" hitSlop={11} onPress={onClose}>
          <AppIcon color={theme.colors.mutedText} name="close" size={22} />
        </PressableScale>
      </View>

      {/* Background-generation context banner */}
      {loadingContext ? (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.subtleSurface,
            borderRadius: radius.sm,
            flexDirection: 'row',
            gap: spacing.sm,
            marginBottom: spacing.lg,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
          }}>
          <AppIcon color={theme.colors.accent} name="refresh" size={14} />
          <AppText tone="muted" variant="secondaryBody" style={{ flex: 1 }}>
            Your outfit recommendations are generating in the background — save your anchor piece while you wait.
          </AppText>
        </View>
      ) : null}

      {/* ── Review state: image first ─────────────────────────────────────── */}
      {showReview ? (
        <View style={{ gap: spacing.lg }}>
          <View style={{ gap: spacing.sm }}>
            {/* overflow: 'hidden' -- a reported bug: the floating "Remove
                photo" trash button (top:8/right:8 below) and the upload
                status overlays are absolutely positioned relative to this
                wrapper, not the inner image box; without this, they could
                render past this wrapper's own intended bounds and visually
                collide with the sketch-generation progress bar/status row
                directly beneath it instead of staying clipped to the photo
                itself. */}
            <View style={{ position: 'relative', overflow: 'hidden' }}>
              {!displayImageUri ? (
                <PressableScale
                  accessibilityLabel={isPicking ? 'Opening photo library' : 'Add a photo'}
                  accessibilityRole="button"
                  disabled={isPicking}
                  onPress={onPickFromLibrary}
                  scaleOnPress={false}
                  style={{
                    alignItems: 'center',
                    aspectRatio: 3 / 4,
                    backgroundColor: theme.colors.card,
                    borderRadius: radius.md,
                    justifyContent: 'center',
                    gap: spacing.sm,
                  }}>
                  <AppIcon color={theme.colors.subtleText} name={isPicking ? 'upload' : 'camera'} size={32} />
                  <AppText tone="muted" variant="metadata">
                    {isPicking ? 'Opening…' : 'Add a photo'}
                  </AppText>
                </PressableScale>
              ) : (
              <View
                onLayout={(e) => onImageLayout(e.nativeEvent.layout.width)}
                style={{
                  aspectRatio: 3 / 4,
                  backgroundColor: theme.colors.card,
                  borderRadius: radius.md,
                  overflow: 'hidden',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                {hasBothImages && cellWidth > 0 ? (
                  <>
                    <View style={{ width: cellWidth, flex: 1, overflow: 'hidden' }} {...carouselPan.panHandlers}>
                      <Animated.View style={{ flexDirection: 'row', width: cellWidth * 2, height: '100%', transform: [{ translateX: carouselSlide }] }}>
                        {/* `contain`, not `cover` -- the user is confirming what
                            will be saved as this item's defining image, so
                            cropping either candidate's edges would hide real
                            detail from that decision. */}
                        <Image contentFit="contain" source={{ uri: sketchImageUrl! }} style={{ width: cellWidth, height: '100%' }} />
                        <Image contentFit="contain" source={{ uri: displayImageUri }} style={{ width: cellWidth, height: '100%' }} />
                      </Animated.View>
                    </View>
                    <View style={{ bottom: 8, flexDirection: 'row', gap: 5, position: 'absolute', alignSelf: 'center' }}>
                      <View style={{ backgroundColor: '#FFF', borderRadius: radius.pill, height: 6, width: 6, opacity: 0.9 }} />
                      <View style={{ backgroundColor: '#FFF', borderRadius: radius.pill, height: 6, width: 6, opacity: 0.45 }} />
                    </View>
                  </>
                ) : (
                  <Image contentFit="contain" source={{ uri: displayImageUri }} style={{ height: '100%', width: '100%' }} />
                )}
              </View>
              )}
              {displayImageUri && !uploadedImageProp ? (
                <PressableScale
                  accessibilityLabel="Remove photo"
                  accessibilityRole="button"
                  hitSlop={6}
                  onPress={onReset}
                  style={{
                    alignItems: 'center',
                    backgroundColor: 'rgba(0,0,0,0.55)',
                    borderRadius: radius.pill,
                    height: 32,
                    justifyContent: 'center',
                    position: 'absolute',
                    right: 8,
                    top: 8,
                    width: 32,
                  }}>
                  <AppIcon color="#FFF" name="trash" size={15} />
                </PressableScale>
              ) : null}

              {/* Upload-status overlay: in flight or failed. Without this, users
                  may hit Save before the upload finishes — saving a record with
                  no original photo URL. */}
              {isUploadingImage ? (
                <View
                  pointerEvents="none"
                  style={{
                    alignItems: 'center',
                    backgroundColor: 'rgba(0,0,0,0.45)',
                    bottom: 0, left: 0, right: 0, top: 0,
                    borderRadius: radius.md,
                    gap: spacing.xs,
                    justifyContent: 'center',
                    position: 'absolute',
                  }}>
                  <AppText variant="secondaryBody" style={{ color: theme.colors.onImageText }}>
                    Uploading… {Math.round(uploadProgress * 100)}%
                  </AppText>
                </View>
              ) : uploadError && isOriginalPhotoPending ? (
                <PressableScale
                  accessibilityLabel="Upload failed — tap to retry"
                  accessibilityRole="button"
                  onPress={onRetryUpload}
                  scaleOnPress={false}
                  style={{
                    alignItems: 'center',
                    backgroundColor: 'rgba(0,0,0,0.6)',
                    bottom: 0, left: 0, right: 0, top: 0,
                    borderRadius: radius.md,
                    gap: spacing.xs,
                    justifyContent: 'center',
                    position: 'absolute',
                  }}>
                  <AppIcon color="#FFF" name="refresh" size={20} />
                  <AppText variant="secondaryBody" style={{ color: theme.colors.onImageText }}>
                    Upload failed — tap to retry
                  </AppText>
                  <AppText variant="metadata" style={{ color: theme.colors.onImageMutedText, paddingHorizontal: spacing.md, textAlign: 'center' }}>
                    {uploadError}
                  </AppText>
                </PressableScale>
              ) : null}
            </View>

            {/* Sketch generation */}
            {isGeneratingSketch ? (
              <View style={{ alignItems: 'center', gap: spacing.sm }}>
                <View style={{ backgroundColor: theme.colors.border, borderRadius: radius.pill, height: 3, overflow: 'hidden', width: '100%' }}>
                  <Animated.View
                    style={{
                      backgroundColor: theme.colors.accent,
                      borderRadius: radius.pill,
                      height: '100%',
                      transform: [{ translateX: sketchTranslateX }],
                      width: 140,
                    }}
                  />
                </View>
                <AppText tone="muted" variant="secondaryBody">Generating sketch…</AppText>
              </View>
            ) : sketchImageUrl ? (
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
                <AppIcon color={theme.colors.accent} name="check-circle" size={14} />
                <AppText tone="muted" variant="metadata">Sketch ready — swipe left to see original photo</AppText>
              </View>
            ) : (
              // A prior attempt that failed (sketchError set) reuses this
              // same control -- onGenerateSketch is already a safe retry --
              // but the label/icon switch to make that explicit, since a
              // user hitting an error here previously had no visible way
              // to tell this tappable row was the retry action.
              <PressableScale onPress={onGenerateSketch} hitSlop={6} scaleOnPress={false} style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
                <AppIcon color={theme.colors.accent} name={sketchError ? 'refresh' : 'magic-wand'} size={14} />
                <AppText variant="secondaryBody" style={{ color: theme.colors.accent }}>
                  {sketchError ? 'Retry generating sketch' : 'Generate sketch'}
                </AppText>
              </PressableScale>
            )}

            {isAnalyzing ? (
              <LoadingState label="Reading item details." />
            ) : (
              <PressableScale onPress={onAIAutofill} hitSlop={6} scaleOnPress={false} style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
                <AppIcon color={theme.colors.accent} name="sparkles" size={14} />
                <AppText variant="secondaryBody" style={{ color: theme.colors.accent }}>Re-run AI autofill</AppText>
              </PressableScale>
            )}

            {sketchError ? <AppText variant="metadata" style={{ color: theme.colors.danger }}>{sketchError}</AppText> : null}
          </View>

          <WardrobePropertyList
            fields={fields}
            setters={{
              setTitle, setBrand, setSize, setCategory, setSubcategory, setPrimaryColor, setMaterial, setNotes,
              setColorFamily, setSilhouette, setFitStatus, setFormality, setWeight, setPattern, setSeason,
              setLensShape, setFrameColor,
            }}
          />

          {saveError ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{saveError}</AppText> : null}
        </View>
      ) : !uploadedImageProp && !manualEntry ? (
        /* ── Capture state: no image yet ───────────────────────────────── */
        <View style={{ gap: spacing.lg }}>
          {isUploadingImage ? (
            <LoadingState label="Uploading photo." />
          ) : isUrlInputVisible ? (
            <View style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
                <TextInput
                  value={productUrl}
                  onChangeText={setProductUrl}
                  placeholder="Paste a product link"
                  placeholderTextColor={theme.colors.subtleText}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  returnKeyType="go"
                  editable={!isImportingFromUrl}
                  onSubmitEditing={onImportFromUrl}
                  style={{
                    borderBottomColor: theme.colors.border,
                    borderBottomWidth: 1,
                    color: theme.colors.text,
                    flex: 1,
                    fontFamily: URL_INPUT_TEXT.fontFamily,
                    fontSize: URL_INPUT_TEXT.fontSize,
                    lineHeight: URL_INPUT_TEXT.lineHeight,
                    paddingVertical: spacing.sm,
                  }}
                />
                <PressableScale
                  accessibilityLabel="Close link input"
                  accessibilityRole="button"
                  onPress={() => setIsUrlInputVisible(false)}
                  disabled={isImportingFromUrl}
                  hitSlop={13}
                  style={{ padding: spacing.xs, opacity: isImportingFromUrl ? 0.4 : 1 }}>
                  <AppIcon color={theme.colors.mutedText} name="close" size={18} />
                </PressableScale>
              </View>
              <PrimaryButton
                label={isImportingFromUrl ? 'Reading page…' : 'Fetch product details'}
                onPress={onImportFromUrl}
                disabled={isImportingFromUrl || !productUrl.trim()}
              />
              {importUrlError ? (
                <AppText variant="metadata" style={{ color: theme.colors.danger }}>{importUrlError}</AppText>
              ) : null}
            </View>
          ) : (
            <View>
              {photoWarning ? (
                <AppText tone="muted" variant="metadata" style={{ marginBottom: spacing.sm }}>{photoWarning}</AppText>
              ) : null}

              <PressableScale disabled={isPicking} onPress={onPickFromLibrary} scaleOnPress={false} style={captureRowStyle}>
                <AppIcon color={theme.colors.text} name="image" size={18} />
                <AppText style={{ flex: 1 }}>{isPickingLibrary ? 'Opening…' : 'Library'}</AppText>
                <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
              </PressableScale>

              <PressableScale disabled={isPicking} onPress={onCapturePhoto} scaleOnPress={false} style={captureRowStyle}>
                <AppIcon color={theme.colors.text} name="camera" size={18} />
                <AppText style={{ flex: 1 }}>{isPickingCamera ? 'Opening…' : 'Camera'}</AppText>
                <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
              </PressableScale>

              <PressableScale disabled={isPicking} onPress={() => setIsUrlInputVisible(true)} scaleOnPress={false} style={captureRowStyle}>
                <AppIcon color={theme.colors.text} name="link" size={18} />
                <AppText style={{ flex: 1 }}>Link</AppText>
                <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
              </PressableScale>

              <PressableScale onPress={() => setManualEntry(true)} scaleOnPress={false} style={captureRowStyle}>
                <AppIcon color={theme.colors.text} name="pencil" size={18} />
                <AppText style={{ flex: 1 }}>Enter manually</AppText>
                <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
              </PressableScale>

              <PressableScale
                onPress={onSwitchToFragrance}
                scaleOnPress={false}
                style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md }}>
                <AppIcon color={theme.colors.mutedText} name="sparkles" size={18} />
                <AppText tone="muted" style={{ flex: 1 }}>Add a fragrance instead</AppText>
                <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
              </PressableScale>
            </View>
          )}
        </View>
      ) : null}

      {/* ── Stable bottom action area ─────────────────────────────────────── */}
      {showReview ? (
        <View style={{ gap: spacing.sm, marginTop: spacing.xl }}>
          <PrimaryButton
            label={
              isSaving
                ? 'Saving'
                : isAnalyzing
                  ? 'Reading details'
                  : isGeneratingSketch
                    ? 'Generating sketch'
                    : isUploadingImage
                      ? `Uploading photo ${Math.round(uploadProgress * 100)}%`
                      : isOriginalPhotoPending && uploadError
                        ? 'Retry photo upload to save'
                        : 'Save to closet'
            }
            loading={isSaving || isAnalyzing || isGeneratingSketch || isUploadingImage}
            onPress={onSave}
            disabled={
              isSaving
              || isAnalyzing
              || isGeneratingSketch
              || isUploadingImage
              || isOriginalPhotoPending
              || !fields.title.trim()
            }
          />
          <PrimaryButton
            label={isInQueue ? 'Cancel remaining' : 'Cancel'}
            onPress={onClose}
            variant="secondary"
          />
        </View>
      ) : null}
    </ScrollView>
  );
}
