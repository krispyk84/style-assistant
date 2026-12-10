import { useState } from 'react';
import { Image } from 'expo-image';
import { Animated, Keyboard, ScrollView, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { LoadingState } from '@/components/ui/loading-state';
import { PillPicker } from '@/components/closet/pill-picker';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import {
  FRAGRANCE_CONCENTRATION_OPTIONS,
  FRAGRANCE_DAY_NIGHT_OPTIONS,
  FRAGRANCE_FORMALITY_OPTIONS,
  FRAGRANCE_SEASON_OPTIONS,
  FRAGRANCE_VIBE_OPTIONS,
} from '@/types/fragrance';
import type { FragranceFormFields } from '@/lib/fragrance-form-mappers';
import { AccordTagInput } from './accord-tag-input';
import { MultiPillPicker } from './multi-pill-picker';

export type SaveFragranceFormProps = {
  // Image area
  displayImageUri: string | null;
  isUploadingImage: boolean;
  uploadProgress: number;
  uploadError: string | null;
  isOriginalPhotoPending: boolean;
  onRetryUpload: () => void;
  isPicking: boolean;
  isPickingLibrary: boolean;
  isPickingCamera: boolean;
  onPickFromLibrary: () => void;
  onCapturePhoto: () => void;
  onReset: () => void;

  // Identify (unified) action
  isIdentifying: boolean;
  identifyError: string | null;
  needsReview: boolean;
  onIdentify: () => void;

  // Bottle sketch
  isGeneratingSketch: boolean;
  sketchImageUrl: string | null;
  sketchTranslateX: Animated.Value;
  sketchError: string | null;

  // Form fields
  fields: FragranceFormFields;
  setBrand: (v: string) => void;
  setName: (v: string) => void;
  setConcentration: (v: string | undefined) => void;
  setAccordNames: (v: string[]) => void;
  setPrimaryVibe: (v: string | undefined) => void;
  setSecondaryVibes: (v: string[]) => void;
  setSeasons: (v: string[]) => void;
  setDayNight: (v: string[]) => void;
  setFormalityTags: (v: string[]) => void;
  setIsSignature: (v: boolean) => void;
  setCurrentVolumeMl: (v: string) => void;
  setUserNotes: (v: string) => void;

  // Save
  isSaving: boolean;
  saveError: string | null;
  onSave: () => void;
  onClose: () => void;

  // Correction affordance — "actually, this is a garment"
  onSwitchToGarment: () => void;
};

// The fragrance inputs are bare RN TextInputs (their eyebrow labels and
// 48pt bordered shape are this form's own design, not the shared TextInput's
// labelled field) — their text still comes from the role table, the same
// pattern the shared TextInput uses.
const FRAGRANCE_INPUT_TEXT = textRoleStyle('body');

export function SaveFragranceForm({
  displayImageUri,
  isUploadingImage,
  uploadProgress,
  uploadError,
  isOriginalPhotoPending,
  onRetryUpload,
  isPicking,
  isPickingLibrary,
  isPickingCamera,
  onPickFromLibrary,
  onCapturePhoto,
  onReset,
  isIdentifying,
  identifyError,
  needsReview,
  onIdentify,
  isGeneratingSketch,
  sketchImageUrl,
  sketchTranslateX,
  sketchError,
  fields,
  setBrand,
  setName,
  setConcentration,
  setAccordNames,
  setPrimaryVibe,
  setSecondaryVibes,
  setSeasons,
  setDayNight,
  setFormalityTags,
  setIsSignature,
  setCurrentVolumeMl,
  setUserNotes,
  isSaving,
  saveError,
  onSave,
  onClose,
  onSwitchToGarment,
}: SaveFragranceFormProps) {
  const { theme } = useTheme();
  const [showingOriginal, setShowingOriginal] = useState(false);

  const inputStyle = {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderRadius: radius.lg,
    borderWidth: 1,
    color: theme.colors.text,
    fontFamily: FRAGRANCE_INPUT_TEXT.fontFamily,
    fontSize: FRAGRANCE_INPUT_TEXT.fontSize,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  } as const;

  const heroImageUri = showingOriginal ? displayImageUri : (sketchImageUrl ?? displayImageUri);
  const noteSummary = [
    fields.topNotes?.length ? `Top: ${fields.topNotes.join(', ')}` : null,
    fields.middleNotes?.length ? `Middle: ${fields.middleNotes.join(', ')}` : null,
    fields.baseNotes?.length ? `Base: ${fields.baseNotes.join(', ')}` : null,
  ].filter(Boolean);

  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      bounces={false}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg, paddingBottom: 320 }}>

      {/* Header */}
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
          <AppIcon color={theme.colors.accent} name="tag" size={18} />
          <AppText variant="eyebrow" tone="muted">
            Add Fragrance
          </AppText>
        </View>
        <PressableScale accessibilityLabel="Close" accessibilityRole="button" hitSlop={11} onPress={onClose}>
          <AppIcon color={theme.colors.mutedText} name="close" size={22} />
        </PressableScale>
      </View>

      {/* Correction affordance — always visible, never forces a restart */}
      <PressableScale onPress={onSwitchToGarment} hitSlop={6} scaleOnPress={false}>
        <AppText tone="muted" variant="metadata" style={{ textDecorationLine: 'underline' }}>
          Not a fragrance? Switch to garment
        </AppText>
      </PressableScale>

      {/* Image area */}
      {displayImageUri ? (
        <View style={{ gap: spacing.sm }}>
          <View style={{ position: 'relative' }}>
            <View
              style={{
                aspectRatio: 3 / 4,
                backgroundColor: theme.colors.card,
                borderRadius: radius.lg,
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              {heroImageUri ? (
                <Image contentFit="cover" source={{ uri: heroImageUri }} style={{ height: '100%', width: '100%' }} />
              ) : null}
            </View>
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

            {isUploadingImage ? (
              <View
                pointerEvents="none"
                style={{
                  alignItems: 'center',
                  backgroundColor: 'rgba(0,0,0,0.45)',
                  bottom: 0, left: 0, right: 0, top: 0,
                  borderRadius: radius.lg,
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
                  borderRadius: radius.lg,
                  gap: spacing.xs,
                  justifyContent: 'center',
                  position: 'absolute',
                }}>
                <AppIcon color="#FFF" name="refresh" size={20} />
                <AppText variant="secondaryBody" style={{ color: theme.colors.onImageText }}>
                  Upload failed — tap to retry
                </AppText>
              </PressableScale>
            ) : null}
          </View>

          {sketchImageUrl && displayImageUri ? (
            <PressableScale onPress={() => setShowingOriginal((s) => !s)} scaleOnPress={false} style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
              <AppIcon color={theme.colors.accent} name="swap" size={14} />
              <AppText tone="muted" variant="metadata">
                {showingOriginal ? 'Showing original photo — tap to see sketch' : 'Showing bottle sketch — tap to see original photo'}
              </AppText>
            </PressableScale>
          ) : null}

          {/* Unified identify action */}
          {isGeneratingSketch || isIdentifying ? (
            <LoadingState label={isIdentifying ? 'Identifying your fragrance.' : 'Visualizing your piece.'} />
          ) : (
            <PressableScale
              accessibilityLabel="Identify, sketch and fill details"
              accessibilityRole="button"
              onPress={onIdentify}
              style={{
                alignItems: 'center',
                backgroundColor: theme.colors.subtleSurface,
                borderColor: theme.colors.border,
                borderRadius: radius.pill,
                borderWidth: 1,
                flexDirection: 'row',
                gap: spacing.sm,
                justifyContent: 'center',
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
              }}>
              <AppIcon color={theme.colors.accent} name="sparkles" size={16} />
              <AppText variant="eyebrow" style={{ color: theme.colors.accent }}>
                Identify, Sketch &amp; Fill Details
              </AppText>
            </PressableScale>
          )}

          {identifyError ? <AppText variant="metadata" style={{ color: theme.colors.danger }}>{identifyError}</AppText> : null}
          {sketchError ? <AppText variant="metadata" style={{ color: theme.colors.danger }}>{sketchError}</AppText> : null}
          {needsReview && !identifyError ? (
            <AppText tone="muted" variant="metadata">
              We couldn&apos;t confidently identify this fragrance — review and complete the details below.
            </AppText>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: spacing.sm }}>
          {isUploadingImage ? (
            <View
              style={{
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: radius.lg,
                borderWidth: 1,
                padding: spacing.md,
                gap: spacing.sm,
                alignItems: 'center',
              }}>
              <AppText tone="muted" variant="secondaryBody">Uploading photo...</AppText>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <PressableScale
                accessibilityLabel={isPickingLibrary ? 'Opening photo library' : 'Library'}
                accessibilityRole="button"
                disabled={isPicking}
                onPress={onPickFromLibrary}
                containerStyle={{ flex: 1, opacity: isPicking ? 0.5 : 1 }}
                style={{
                  alignItems: 'center',
                  backgroundColor: theme.colors.subtleSurface,
                  borderColor: theme.colors.border,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  flexDirection: 'row',
                  gap: spacing.xs,
                  justifyContent: 'center',
                  minHeight: 48,
                  paddingHorizontal: spacing.md,
                }}>
                <AppIcon color={theme.colors.text} name="image" size={16} />
                <AppText>{isPickingLibrary ? 'Opening...' : 'Library'}</AppText>
              </PressableScale>

              <PressableScale
                accessibilityLabel={isPickingCamera ? 'Opening camera' : 'Camera'}
                accessibilityRole="button"
                disabled={isPicking}
                onPress={onCapturePhoto}
                containerStyle={{ flex: 1, opacity: isPicking ? 0.5 : 1 }}
                style={{
                  alignItems: 'center',
                  backgroundColor: theme.colors.subtleSurface,
                  borderColor: theme.colors.border,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  flexDirection: 'row',
                  gap: spacing.xs,
                  justifyContent: 'center',
                  minHeight: 48,
                  paddingHorizontal: spacing.md,
                }}>
                <AppIcon color={theme.colors.text} name="camera" size={16} />
                <AppText>{isPickingCamera ? 'Opening...' : 'Camera'}</AppText>
              </PressableScale>
            </View>
          )}
          <AppText tone="muted" variant="metadata">
            Or skip the photo and enter the details manually below.
          </AppText>
        </View>
      )}

      {/* Form fields */}
      <View style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1, gap: spacing.xs }}>
            <AppText variant="eyebrow" tone="muted">Brand</AppText>
            <TextInput value={fields.brand} onChangeText={setBrand} placeholder="e.g. Le Labo" placeholderTextColor={theme.colors.subtleText} returnKeyType="next" style={inputStyle} />
          </View>
          <View style={{ flex: 1, gap: spacing.xs }}>
            <AppText variant="eyebrow" tone="muted">Name</AppText>
            <TextInput value={fields.name} onChangeText={setName} placeholder="e.g. Santal 33" placeholderTextColor={theme.colors.subtleText} returnKeyType="next" style={inputStyle} />
          </View>
        </View>

        <PillPicker label="Concentration" options={FRAGRANCE_CONCENTRATION_OPTIONS} value={fields.concentration} onChange={setConcentration} />

        <AccordTagInput value={fields.accordNames} onChange={setAccordNames} />

        {noteSummary.length > 0 ? (
          <View style={{ gap: spacing.xs }}>
            <AppText variant="eyebrow" tone="muted">Notes</AppText>
            <AppText tone="muted" variant="secondaryBody">{noteSummary.join(' · ')}</AppText>
          </View>
        ) : null}

        <PillPicker label="Primary Vibe" options={FRAGRANCE_VIBE_OPTIONS} value={fields.primaryVibe} onChange={setPrimaryVibe} />
        <MultiPillPicker label="Also Fits" options={FRAGRANCE_VIBE_OPTIONS} value={fields.secondaryVibes} onChange={setSecondaryVibes} />
        <MultiPillPicker label="Best Seasons" options={FRAGRANCE_SEASON_OPTIONS} value={fields.seasons} onChange={setSeasons} />
        <MultiPillPicker label="Best Time" options={FRAGRANCE_DAY_NIGHT_OPTIONS} value={fields.dayNight} onChange={setDayNight} />
        <MultiPillPicker label="Formality" options={FRAGRANCE_FORMALITY_OPTIONS} value={fields.formalityTags} onChange={setFormalityTags} />

        <PressableScale
          accessibilityLabel="This is one of my signature fragrances"
          accessibilityRole="checkbox"
          accessibilityState={{ checked: fields.isSignature }}
          onPress={() => setIsSignature(!fields.isSignature)}
          style={{
            alignItems: 'center',
            backgroundColor: fields.isSignature ? theme.colors.accent : theme.colors.surface,
            borderColor: fields.isSignature ? theme.colors.accent : theme.colors.border,
            borderRadius: radius.lg,
            borderWidth: 1,
            flexDirection: 'row',
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
          }}>
          <AppIcon color={fields.isSignature ? theme.colors.inverseText : theme.colors.mutedText} name="star" size={16} />
          <AppText variant="secondaryBody" style={{ color: fields.isSignature ? theme.colors.inverseText : theme.colors.text }}>
            This is one of my signature fragrances
          </AppText>
        </PressableScale>

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1, gap: spacing.xs }}>
            <AppText variant="eyebrow" tone="muted">Bottle Size Left (ml)</AppText>
            <TextInput
              value={fields.currentVolumeMl}
              onChangeText={setCurrentVolumeMl}
              placeholder="Optional"
              placeholderTextColor={theme.colors.subtleText}
              keyboardType="numeric"
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
              style={inputStyle}
            />
          </View>
        </View>

        <View style={{ gap: spacing.xs }}>
          <AppText variant="eyebrow" tone="muted">Notes</AppText>
          <TextInput
            value={fields.userNotes}
            onChangeText={setUserNotes}
            placeholder="Any additional details..."
            placeholderTextColor={theme.colors.subtleText}
            multiline
            numberOfLines={3}
            style={[inputStyle, { minHeight: 80, paddingTop: spacing.sm, textAlignVertical: 'top' }]}
          />
        </View>

        {saveError ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{saveError}</AppText> : null}

        <PrimaryButton
          label={
            isSaving
              ? 'Saving'
              : isUploadingImage
                ? `Uploading photo ${Math.round(uploadProgress * 100)}%`
                : isOriginalPhotoPending && uploadError
                  ? 'Retry photo upload to save'
                  : 'Save to Closet'
          }
          loading={isSaving || isUploadingImage}
          onPress={onSave}
          disabled={isSaving || isUploadingImage || isOriginalPhotoPending || !fields.brand.trim() || !fields.name.trim()}
        />
        <PrimaryButton label="Cancel" onPress={onClose} variant="secondary" />
      </View>
    </ScrollView>
  );
}
