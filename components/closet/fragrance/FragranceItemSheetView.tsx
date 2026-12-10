import { useState } from 'react';
import { Image } from 'expo-image';
import { Keyboard, ScrollView, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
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
import type { UserFragrance } from '@/types/fragrance';
import { AccordTagInput } from './accord-tag-input';
import { MultiPillPicker } from './multi-pill-picker';
import { PillPicker } from '@/components/closet/pill-picker';
import { useFragranceItemEditor } from './useFragranceItemEditor';
import { useFragranceItemSubmit } from './useFragranceItemSubmit';

export type FragranceItemSheetViewProps = {
  item: UserFragrance | null;
  onClose: () => void;
  onSaved: (item: UserFragrance) => void;
  onDeleted: (id: string) => void;
};

// The edit inputs are bare RN TextInputs (their eyebrow labels and 48pt
// bordered shape are this sheet's own design, not the shared TextInput's
// labelled field) — their text still comes from the role table, the same
// pattern the shared TextInput uses.
const INPUT_TEXT = textRoleStyle('body');

export function FragranceItemSheetView({ item, onClose, onSaved, onDeleted }: FragranceItemSheetViewProps) {
  if (!item) return null;
  return <FragranceItemSheetInner item={item} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} />;
}

function FragranceItemSheetInner({ item, onClose, onSaved, onDeleted }: Required<Omit<FragranceItemSheetViewProps, 'item'>> & { item: UserFragrance }) {
  const { theme } = useTheme();
  const [isEditing, setIsEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const editor = useFragranceItemEditor(item);
  const submit = useFragranceItemSubmit({
    onSaved: (updated) => { onSaved(updated); setIsEditing(false); },
    onDeleted,
  });

  const thumbnailUri = item.bottleSketchUrl ?? item.originalImageUrl;
  const vibeLabel = FRAGRANCE_VIBE_OPTIONS.find((v) => v.value === item.fragrance.primaryVibe)?.label;
  const accordNames = item.fragrance.mainAccords?.map((a) => a.name) ?? [];

  // Centered fade dialog -> canonical BottomSheetModal (the StylistChooserModal
  // conversion, 05B): the sheet owns motion, Reduce Motion, drag-to-dismiss,
  // safe-area insets, keyboard avoidance and backdrop. The parent mounts this
  // conditionally and unmounts in onClose.
  return (
    <BottomSheetModal visible maxHeight="92%" onClose={onClose} accessibilityLabel="Fragrance details">
      <ScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg, paddingBottom: 280 }}>

        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
            <AppIcon color={theme.colors.accent} name="tag" size={18} />
            <AppText variant="eyebrow" tone="muted">
              {isEditing ? 'Edit Fragrance' : 'Fragrance'}
            </AppText>
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            {!isEditing ? (
              <PressableScale accessibilityLabel="Edit fragrance" accessibilityRole="button" hitSlop={13} onPress={() => setIsEditing(true)}>
                <AppIcon color={theme.colors.mutedText} name="pencil" size={18} />
              </PressableScale>
            ) : null}
            <PressableScale accessibilityLabel="Close" accessibilityRole="button" hitSlop={11} onPress={onClose}>
              <AppIcon color={theme.colors.mutedText} name="close" size={22} />
            </PressableScale>
          </View>
        </View>

        {thumbnailUri ? (
          // `contain`, not `cover` -- a single item's own sketch, same
          // full-visibility convention as ClosetItemSheetView.
          <View style={{ aspectRatio: 3 / 4, alignItems: 'center', backgroundColor: theme.colors.card, borderRadius: radius.lg, justifyContent: 'center', overflow: 'hidden' }}>
            <Image contentFit="contain" source={{ uri: thumbnailUri }} style={{ height: '100%', width: '100%' }} />
          </View>
        ) : null}

        <View style={{ gap: 2 }}>
          <AppText variant="itemTitle">{item.fragrance.brand}</AppText>
          <AppText tone="muted" variant="secondaryBody">{item.fragrance.name}</AppText>
        </View>

            {!isEditing ? (
              <View style={{ gap: spacing.md }}>
                {item.fragrance.concentration ? (
                  <DetailRow label="Concentration" value={item.fragrance.concentration} />
                ) : null}
                {vibeLabel ? <DetailRow label="Primary Vibe" value={vibeLabel} /> : null}
                {accordNames.length > 0 ? <DetailRow label="Main Accords" value={accordNames.join(', ')} /> : null}
                {item.currentVolumeMl != null ? <DetailRow label="Bottle Size Left" value={`${item.currentVolumeMl} ml`} /> : null}
                {item.userNotes ? <DetailRow label="Notes" value={item.userNotes} /> : null}
                {item.isSignature ? (
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
                    <AppIcon color={theme.colors.accent} name="star" size={14} />
                    <AppText tone="muted" variant="secondaryBody">Signature fragrance</AppText>
                  </View>
                ) : null}
              </View>
            ) : (
              <View style={{ gap: spacing.md }}>
                <PillPicker label="Concentration" options={FRAGRANCE_CONCENTRATION_OPTIONS} value={editor.fields.concentration} onChange={editor.setters.setConcentration} />
                <AccordTagInput value={editor.fields.accordNames} onChange={editor.setters.setAccordNames} />
                <PillPicker label="Primary Vibe" options={FRAGRANCE_VIBE_OPTIONS} value={editor.fields.primaryVibe} onChange={editor.setters.setPrimaryVibe} />
                <MultiPillPicker label="Also Fits" options={FRAGRANCE_VIBE_OPTIONS} value={editor.fields.secondaryVibes} onChange={editor.setters.setSecondaryVibes} />
                <MultiPillPicker label="Best Seasons" options={FRAGRANCE_SEASON_OPTIONS} value={editor.fields.seasons} onChange={editor.setters.setSeasons} />
                <MultiPillPicker label="Best Time" options={FRAGRANCE_DAY_NIGHT_OPTIONS} value={editor.fields.dayNight} onChange={editor.setters.setDayNight} />
                <MultiPillPicker label="Formality" options={FRAGRANCE_FORMALITY_OPTIONS} value={editor.fields.formalityTags} onChange={editor.setters.setFormalityTags} />

                <PressableScale
                  accessibilityLabel="Signature fragrance"
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: editor.fields.isSignature }}
                  onPress={() => editor.setters.setIsSignature(!editor.fields.isSignature)}
                  style={{
                    alignItems: 'center',
                    backgroundColor: editor.fields.isSignature ? theme.colors.accent : theme.colors.surface,
                    borderColor: editor.fields.isSignature ? theme.colors.accent : theme.colors.border,
                    borderRadius: radius.lg,
                    borderWidth: 1,
                    flexDirection: 'row',
                    gap: spacing.sm,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.sm,
                  }}>
                  <AppIcon color={editor.fields.isSignature ? theme.colors.inverseText : theme.colors.mutedText} name="star" size={16} />
                  <AppText variant="secondaryBody" style={{ color: editor.fields.isSignature ? theme.colors.inverseText : theme.colors.text }}>
                    Signature fragrance
                  </AppText>
                </PressableScale>

                <View style={{ gap: spacing.xs }}>
                  <AppText variant="eyebrow" tone="muted">Bottle Size Left (ml)</AppText>
                  <TextInput
                    value={editor.fields.currentVolumeMl}
                    onChangeText={editor.setters.setCurrentVolumeMl}
                    placeholder="Optional"
                    placeholderTextColor={theme.colors.subtleText}
                    keyboardType="numeric"
                    returnKeyType="done"
                    onSubmitEditing={Keyboard.dismiss}
                    style={{
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      borderRadius: radius.lg,
                      borderWidth: 1,
                      color: theme.colors.text,
                      fontFamily: INPUT_TEXT.fontFamily,
                      fontSize: INPUT_TEXT.fontSize,
                      minHeight: 48,
                      paddingHorizontal: spacing.md,
                    }}
                  />
                </View>

                <View style={{ gap: spacing.xs }}>
                  <AppText variant="eyebrow" tone="muted">Notes</AppText>
                  <TextInput
                    value={editor.fields.userNotes}
                    onChangeText={editor.setters.setUserNotes}
                    placeholder="Any additional details..."
                    placeholderTextColor={theme.colors.subtleText}
                    multiline
                    numberOfLines={3}
                    style={{
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      borderRadius: radius.lg,
                      borderWidth: 1,
                      color: theme.colors.text,
                      fontFamily: INPUT_TEXT.fontFamily,
                      fontSize: INPUT_TEXT.fontSize,
                      minHeight: 80,
                      paddingHorizontal: spacing.md,
                      paddingTop: spacing.sm,
                      textAlignVertical: 'top',
                    }}
                  />
                </View>

                {submit.saveError ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{submit.saveError}</AppText> : null}

                <PrimaryButton
                  label={submit.isSaving ? 'Saving' : 'Save Changes'}
                  loading={submit.isSaving}
                  onPress={() => void submit.handleSave(item, editor.getFields())}
                  disabled={submit.isSaving}
                />
                <PrimaryButton label="Cancel" onPress={() => setIsEditing(false)} variant="secondary" />
              </View>
            )}

            {!isEditing ? (
              confirmingDelete ? (
                <View style={{ gap: spacing.sm }}>
                  {submit.deleteError ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{submit.deleteError}</AppText> : null}
                  <AppText tone="muted" variant="secondaryBody">
                    Remove this fragrance from your closet? It will no longer be recommended with outfits.
                  </AppText>
                  <PrimaryButton
                    label={submit.isDeleting ? 'Removing' : 'Remove from Closet'}
                    onPress={() => void submit.handleDelete(item)}
                    loading={submit.isDeleting}
                    variant="danger"
                  />
                  <PrimaryButton label="Cancel" onPress={() => setConfirmingDelete(false)} variant="secondary" />
                </View>
              ) : (
                <PressableScale accessibilityLabel="Remove from closet" accessibilityRole="button" onPress={() => setConfirmingDelete(true)} hitSlop={6} scaleOnPress={false}>
                  <AppText variant="secondaryBody" style={{ color: theme.colors.danger, textAlign: 'center' }}>Remove from Closet</AppText>
                </PressableScale>
              )
            ) : null}
      </ScrollView>
    </BottomSheetModal>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <AppText variant="eyebrow" tone="muted">{label}</AppText>
      <AppText variant="secondaryBody">{value}</AppText>
    </View>
  );
}
