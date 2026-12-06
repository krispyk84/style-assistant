import { useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { FormField } from '@/components/ui/form-field';
import { PrimaryButton } from '@/components/ui/primary-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { LocalImageAsset } from '@/types/media';
import type { Profile, ProfileValidationErrors } from '@/types/profile';
import { ImagePickerField } from './image-picker-field';
import type { HeightUnit, WeightUnit } from './profile-form-mappers';
import type { PickerConfig, PickerFieldKey } from './useProfileForm';

// ── Props ─────────────────────────────────────────────────────────────────────

export type ProfileFormViewProps = {
  // Form state
  profile: Profile;
  heightUnit: HeightUnit;
  heightFeet: string;
  heightInches: string;
  weightUnit: WeightUnit;
  weightValue: string;
  errors: ProfileValidationErrors;
  pickerField: PickerFieldKey | null;
  pickerConfigs: Record<PickerFieldKey, PickerConfig>;

  // Reference headshot
  headshotImage: LocalImageAsset | null;
  isPickingHeadshot: boolean;
  isUploadingHeadshot: boolean;
  headshotError: string | null;
  pickHeadshotFromLibrary: () => void;
  takeHeadshotPhoto: () => void;
  removeHeadshot: () => void;

  // Field setters
  setHeightFeet: (v: string) => void;
  setHeightInches: (v: string) => void;
  setWeightValue: (v: string) => void;
  setPickerField: (field: PickerFieldKey | null) => void;

  // Handlers
  updateField: <K extends keyof Profile>(key: K, value: Profile[K]) => void;
  handleHeightUnitChange: (unit: string) => void;
  handleWeightUnitChange: (unit: string) => void;
  handleSubmit: () => void;

  // Parent props
  submitLabel: string;
  disabled: boolean;
};

// ── View ──────────────────────────────────────────────────────────────────────
//
// Grouped into compact, native-feeling sections (DESIGN.md's Profile brief):
// short-value fields (gender, fit preference, budget, ...) are tappable
// label/value rows that open the shared PickerModal, not full-width
// segmented controls or boxed pickers. Height and weight stay real inputs
// (they're not a short fixed set of options) but collapse to a single
// summary row until tapped, so the common "glance at my settings" view
// doesn't carry two always-expanded numeric editors.

export function ProfileFormView({
  profile,
  heightUnit,
  heightFeet,
  heightInches,
  weightUnit,
  weightValue,
  errors,
  pickerField,
  pickerConfigs,
  headshotImage,
  isPickingHeadshot,
  isUploadingHeadshot,
  headshotError,
  pickHeadshotFromLibrary,
  takeHeadshotPhoto,
  removeHeadshot,
  setHeightFeet,
  setHeightInches,
  setWeightValue,
  setPickerField,
  updateField,
  handleHeightUnitChange,
  handleWeightUnitChange,
  handleSubmit,
  submitLabel,
  disabled,
}: ProfileFormViewProps) {
  const { theme } = useTheme();
  const [heightExpanded, setHeightExpanded] = useState(false);
  const [weightExpanded, setWeightExpanded] = useState(false);

  const inputStyle = {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: theme.colors.text,
    fontFamily: theme.fonts.sans,
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: spacing.md,
  } as const;

  const heightValueLabel = `${Math.round(parseFloat(profile.heightCm)) || 0} cm`;
  const weightValueLabel = `${Math.round(parseFloat(profile.weightKg)) || 0} kg`;

  return (
    <View style={{ gap: spacing.xl }}>
      <FormField label="First name" hint="Used to personalise your home screen greeting.">
        <TextInput
          autoCapitalize="words"
          autoCorrect={false}
          onChangeText={(value) => updateField('name', value)}
          placeholder="Your name"
          placeholderTextColor={theme.colors.subtleText}
          style={inputStyle}
          value={profile.name}
        />
      </FormField>

      {/* ── Personal appearance ──────────────────────────────────────────── */}
      <ProfileSection title="Personal appearance">
        <ProfileRow {...rowProps(pickerConfigs.gender)} onPress={() => setPickerField('gender')} />

        <ImagePickerField
          label="Reference headshot"
          hint="A clear photo of your face and body helps outfit sketches look more like you. Stays on this device."
          image={headshotImage}
          isPicking={isPickingHeadshot || isUploadingHeadshot}
          error={headshotError}
          statusMessage={isUploadingHeadshot ? 'Saving...' : null}
          pickLabel="Choose from library"
          contentPosition="top"
          onPick={pickHeadshotFromLibrary}
          onTakePhoto={takeHeadshotPhoto}
          onRemove={removeHeadshot}
        />

        {profile.gender !== 'non-binary' ? (
          <ProfileRow {...rowProps(pickerConfigs.bodyType)} onPress={() => setPickerField('bodyType')} />
        ) : null}
        {profile.gender === 'woman' ? (
          <ProfileRow {...rowProps(pickerConfigs.weightDistribution)} onPress={() => setPickerField('weightDistribution')} />
        ) : null}
        {profile.gender === 'man' ? (
          <ProfileRow {...rowProps(pickerConfigs.fitTendency)} onPress={() => setPickerField('fitTendency')} />
        ) : null}
        <ProfileRow {...rowProps(pickerConfigs.hairColor)} onPress={() => setPickerField('hairColor')} />
        <ProfileRow {...rowProps(pickerConfigs.skinTone)} onPress={() => setPickerField('skinTone')} isLast />
      </ProfileSection>

      {/* ── Measurements ──────────────────────────────────────────────────── */}
      <ProfileSection title="Measurements">
        <ProfileRow label="Height" value={heightValueLabel} onPress={() => setHeightExpanded((v) => !v)} expanded={heightExpanded}>
          <View style={{ gap: spacing.md, paddingBottom: spacing.md }}>
            <SegmentedControl options={['cm', 'ft']} value={heightUnit} onChange={handleHeightUnitChange} />
            {heightUnit === 'cm' ? (
              <TextInput
                keyboardType="number-pad"
                onChangeText={(value) => updateField('heightCm', value.replace(/[^0-9]/g, ''))}
                placeholder="183"
                placeholderTextColor={theme.colors.subtleText}
                style={inputStyle}
                value={profile.heightCm}
              />
            ) : (
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <View style={{ flex: 1, gap: spacing.xs }}>
                  <TextInput
                    keyboardType="number-pad"
                    onChangeText={(v) => setHeightFeet(v.replace(/[^0-9]/g, ''))}
                    placeholder="5"
                    placeholderTextColor={theme.colors.subtleText}
                    style={inputStyle}
                    value={heightFeet}
                  />
                  <AppText tone="muted" style={{ fontSize: 11, textAlign: 'center' }}>feet</AppText>
                </View>
                <View style={{ flex: 1, gap: spacing.xs }}>
                  <TextInput
                    keyboardType="decimal-pad"
                    onChangeText={(v) => setHeightInches(v.replace(/[^0-9.]/g, ''))}
                    placeholder="10"
                    placeholderTextColor={theme.colors.subtleText}
                    style={inputStyle}
                    value={heightInches}
                  />
                  <AppText tone="muted" style={{ fontSize: 11, textAlign: 'center' }}>inches</AppText>
                </View>
              </View>
            )}
            {errors.heightCm ? <AppText style={{ color: theme.colors.danger }}>{errors.heightCm as string}</AppText> : null}
          </View>
        </ProfileRow>

        <ProfileRow label="Weight" value={weightValueLabel} onPress={() => setWeightExpanded((v) => !v)} expanded={weightExpanded} isLast>
          <View style={{ gap: spacing.md, paddingBottom: spacing.md }}>
            <SegmentedControl options={['kg', 'lbs']} value={weightUnit} onChange={handleWeightUnitChange} />
            <TextInput
              keyboardType="number-pad"
              onChangeText={(value) => setWeightValue(value.replace(/[^0-9]/g, ''))}
              placeholder={weightUnit === 'kg' ? '79' : '174'}
              placeholderTextColor={theme.colors.subtleText}
              style={inputStyle}
              value={weightValue}
            />
            {errors.weightKg ? <AppText style={{ color: theme.colors.danger }}>{errors.weightKg as string}</AppText> : null}
          </View>
        </ProfileRow>
      </ProfileSection>

      {/* ── Style preferences ────────────────────────────────────────────── */}
      <ProfileSection title="Style preferences">
        <ProfileRow {...rowProps(pickerConfigs.fitPreference)} onPress={() => setPickerField('fitPreference')} />
        <ProfileRow {...rowProps(pickerConfigs.stylePreference)} onPress={() => setPickerField('stylePreference')} />
        <ProfileRow {...rowProps(pickerConfigs.budget)} onPress={() => setPickerField('budget')} />
        <ProfileRow {...rowProps(pickerConfigs.summerBottomPreference)} onPress={() => setPickerField('summerBottomPreference')} isLast />
      </ProfileSection>

      {/* ── Regional preferences ─────────────────────────────────────────── */}
      <ProfileSection title="Regional preferences">
        <ProfileRow {...rowProps(pickerConfigs.temperatureUnit)} onPress={() => setPickerField('temperatureUnit')} isLast />
      </ProfileSection>

      {/* ── Additional context ───────────────────────────────────────────── */}
      <FormField label="Notes" hint="Optional context like profession, climate, or wardrobe pain points." error={errors.notes as string | undefined}>
        <TextInput
          multiline
          numberOfLines={4}
          onChangeText={(value) => updateField('notes', value)}
          placeholder="Optional notes"
          placeholderTextColor={theme.colors.subtleText}
          style={[inputStyle, { minHeight: 120, paddingTop: spacing.md, textAlignVertical: 'top' }]}
          value={profile.notes}
        />
      </FormField>

      <View style={{ gap: spacing.sm }}>
        <PrimaryButton disabled={disabled} loading={disabled} label={disabled ? 'Saving' : submitLabel} onPress={handleSubmit} />
        <AppText tone="muted">Saved on this device and used for personalized guidance.</AppText>
      </View>

      <PickerModal
        visible={Boolean(pickerField)}
        title={pickerField ? pickerConfigs[pickerField].label : ''}
        description={pickerField ? pickerConfigs[pickerField].description : undefined}
        options={pickerField ? pickerConfigs[pickerField].options : []}
        value={pickerField ? pickerConfigs[pickerField].value : ''}
        displayLabels={pickerField ? pickerConfigs[pickerField].displayLabels : undefined}
        onClose={() => setPickerField(null)}
        onSelect={(value) => {
          if (!pickerField) return;
          pickerConfigs[pickerField].onChange(value);
          setPickerField(null);
        }}
      />
    </View>
  );
}

// ── Private UI components ─────────────────────────────────────────────────────

function rowProps(config: PickerConfig) {
  return {
    label: config.label,
    value: config.displayLabels?.[config.value] ?? config.value.replaceAll('-', ' '),
    capitalizeValue: !config.displayLabels,
  };
}

function ProfileSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="sectionTitle">{title}</AppText>
      <View>{children}</View>
    </View>
  );
}

function ProfileRow({
  label,
  value,
  capitalizeValue = false,
  onPress,
  isLast = false,
  expanded,
  children,
}: {
  label: string;
  value: string;
  capitalizeValue?: boolean;
  onPress: () => void;
  isLast?: boolean;
  /** When provided (even as false), this row is expandable and `children` render below it while true. */
  expanded?: boolean;
  children?: React.ReactNode;
}) {
  const { theme } = useTheme();
  const isExpandable = expanded !== undefined;
  return (
    <View style={{ borderBottomColor: theme.colors.border, borderBottomWidth: isLast && !(isExpandable && expanded) ? 0 : 1 }}>
      <Pressable
        onPress={onPress}
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          gap: spacing.md,
          justifyContent: 'space-between',
          paddingVertical: spacing.md,
        }}>
        <AppText>{label}</AppText>
        <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: spacing.xs, justifyContent: 'flex-end' }}>
          <AppText tone="muted" numberOfLines={1} style={{ textAlign: 'right', textTransform: capitalizeValue ? 'capitalize' : 'none' }}>
            {value}
          </AppText>
          <AppIcon color={theme.colors.subtleText} name={isExpandable ? (expanded ? 'chevron-up' : 'chevron-down') : 'chevron-right'} size={16} />
        </View>
      </Pressable>
      {isExpandable && expanded ? children : null}
    </View>
  );
}

function PickerModal({
  visible,
  title,
  description,
  options,
  value,
  displayLabels,
  onClose,
  onSelect,
}: {
  visible: boolean;
  title: string;
  description?: string;
  options: readonly string[];
  value: string;
  displayLabels?: Record<string, string>;
  onClose: () => void;
  onSelect: (value: string) => void;
}) {
  const { theme } = useTheme();
  const optionStyle = {
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 50,
    paddingHorizontal: spacing.md,
  } as const;

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <Pressable
        onPress={onClose}
        style={{
          alignItems: 'center',
          backgroundColor: theme.colors.overlay,
          flex: 1,
          justifyContent: 'center',
          padding: spacing.lg,
        }}>
        <Pressable
          onPress={(event) => event.stopPropagation()}
          style={{
            backgroundColor: theme.colors.background,
            borderColor: theme.colors.border,
            borderRadius: radius.lg,
            borderWidth: 1,
            gap: spacing.lg,
            maxWidth: 420,
            padding: spacing.lg,
            width: '100%',
          }}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">{title}</AppText>
            {description ? <AppText tone="muted">{description}</AppText> : null}
          </View>
          <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: spacing.sm }}>
            {options.map((option) => {
              const isSelected = option === value;
              return (
                <Pressable
                  key={option}
                  onPress={() => onSelect(option)}
                  style={[
                    optionStyle,
                    { borderColor: isSelected ? theme.colors.accent : theme.colors.border },
                  ]}>
                  <AppText style={{ textTransform: displayLabels ? 'none' : 'capitalize' }}>
                    {displayLabels?.[option] ?? option.replaceAll('-', ' ')}
                  </AppText>
                  {isSelected ? <AppIcon color={theme.colors.accent} name="check-circle" size={20} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable onPress={onClose} style={optionStyle}>
            <AppText>Cancel</AppText>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
