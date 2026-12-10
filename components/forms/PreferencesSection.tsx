import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { SelectionSheet, type SelectionSheetOption } from '@/components/ui/selection-sheet';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { WeatherSeason } from '@/types/weather';
import { OptionalItemRow } from './look-form-primitives';
import type { useCreateLookRequestForm } from './useCreateLookRequestForm';

// Typed text takes the `body` role's family/size (no lineHeight on a
// TextInput -- see components/ui/text-input.tsx).
const INPUT_TEXT = textRoleStyle('body');

const VIBE_SUGGESTIONS = ['Old Money', 'Resort', 'Minimalist', 'European Summer', 'Streetwear', 'Coastal'];

type SeasonValue = 'automatic' | WeatherSeason;

const SEASON_OPTIONS: SelectionSheetOption<SeasonValue>[] = [
  { value: 'automatic', label: 'Automatic' },
  { value: 'spring', label: 'Spring' },
  { value: 'summer', label: 'Summer' },
  { value: 'fall', label: 'Fall' },
  { value: 'winter', label: 'Winter' },
];

function seasonLabel(value: SeasonValue): string {
  return SEASON_OPTIONS.find((o) => o.value === value)?.label ?? 'Automatic';
}

// ── Preferences. ───────────────────────────────────────────────────────────────
// One disclosure consolidating what used to be four separate collapsible
// sections (Season / Style Keywords / Optional Items / Additional Details) —
// DESIGN.md's Preferences consolidation. Entirely optional; collapsed by
// default unless the brief already carries a non-default value.

export function PreferencesSection({ lookForm }: { lookForm: ReturnType<typeof useCreateLookRequestForm> }) {
  const { theme } = useTheme();
  const {
    isPreferencesExpanded, setIsPreferencesExpanded,
    selectedSeason, setSelectedSeason,
    vibeKeywords, setVibeKeywords, toggleVibeKeyword,
    includeBag, includeHat, toggleIncludeBag, toggleIncludeHat,
    additionalDetails, setAdditionalDetails,
  } = lookForm;
  const [isSeasonSheetOpen, setIsSeasonSheetOpen] = useState(false);

  const seasonValue: SeasonValue = selectedSeason ?? 'automatic';
  const selectedStyleKeywords = vibeKeywords.split(',').map((k) => k.trim()).filter(Boolean);

  const summaryParts = [
    selectedSeason ? seasonLabel(selectedSeason) : null,
    selectedStyleKeywords.length ? selectedStyleKeywords.join(', ') : null,
    includeBag ? 'Bag' : null,
    includeHat ? 'Hat' : null,
    additionalDetails.trim() ? 'Notes added' : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <View style={{ gap: spacing.md }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityState={{ expanded: isPreferencesExpanded }}
        accessibilityLabel={isPreferencesExpanded ? 'Collapse preferences' : 'Expand preferences'}
        onPress={() => setIsPreferencesExpanded((v) => !v)}
        scaleOnPress={false}
        style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ flex: 1, gap: 2, paddingRight: spacing.md }}>
          <AppText variant="sectionHeading">Preferences.</AppText>
          {!isPreferencesExpanded && summaryParts.length ? (
            <AppText variant="metadata" numberOfLines={1} tone="muted">{summaryParts.join(' · ')}</AppText>
          ) : null}
        </View>
        <AppIcon color={theme.colors.text} name={isPreferencesExpanded ? 'chevron-up' : 'chevron-down'} size={18} />
      </PressableScale>

      {isPreferencesExpanded ? (
        <View style={{ gap: spacing.lg }}>

          {/* Season */}
          <PressableScale
            accessibilityLabel={`Season, ${seasonLabel(seasonValue)}`}
            accessibilityRole="button"
            onPress={() => setIsSeasonSheetOpen(true)}
            scaleOnPress={false}
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.xs }}>
            <AppText>Season</AppText>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
              <AppText tone="muted">{seasonLabel(seasonValue)}</AppText>
              <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
            </View>
          </PressableScale>

          {/* Style */}
          <View style={{ gap: spacing.sm }}>
            <AppText>Style</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {VIBE_SUGGESTIONS.map((keyword) => {
                const isSelected = selectedStyleKeywords.some((k) => k.toLowerCase() === keyword.toLowerCase());
                return (
                  <PressableScale
                    key={keyword}
                    accessibilityLabel={keyword}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => toggleVibeKeyword(keyword)}
                    style={{
                      backgroundColor: isSelected ? theme.colors.accent : theme.colors.surface,
                      borderColor: isSelected ? theme.colors.accent : theme.colors.border,
                      borderRadius: radius.pill,
                      borderWidth: 1,
                      paddingHorizontal: spacing.sm,
                      paddingVertical: spacing.xs,
                    }}>
                    <AppText variant="label" style={{ color: isSelected ? theme.colors.inverseText : theme.colors.text }}>
                      {keyword}
                    </AppText>
                  </PressableScale>
                );
              })}
            </View>
            <TextInput
              multiline
              accessibilityLabel="Custom style"
              autoCapitalize="words"
              onChangeText={setVibeKeywords}
              placeholder="A custom aesthetic, if these don't fit..."
              placeholderTextColor={theme.colors.subtleText}
              style={{
                backgroundColor: theme.colors.subtleSurface,
                borderRadius: radius.sm,
                color: theme.colors.text,
                fontFamily: INPUT_TEXT.fontFamily,
                fontSize: INPUT_TEXT.fontSize,
                minHeight: 44,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
              }}
              value={vibeKeywords}
            />
          </View>

          {/* Accessories */}
          <View style={{ gap: 2 }}>
            <AppText style={{ marginBottom: spacing.xs }}>Accessories</AppText>
            <OptionalItemRow label="Include a bag" checked={includeBag} onToggle={toggleIncludeBag} />
            <OptionalItemRow label="Include a hat" checked={includeHat} onToggle={toggleIncludeHat} />
          </View>

          {/* Additional instructions */}
          <View style={{ gap: spacing.sm }}>
            <AppText>Additional instructions</AppText>
            <TextInput
              multiline
              accessibilityLabel="Additional instructions"
              autoCapitalize="sentences"
              onChangeText={setAdditionalDetails}
              placeholder="Occasion, preferences or anything to avoid…"
              placeholderTextColor={theme.colors.subtleText}
              maxLength={500}
              style={{
                backgroundColor: theme.colors.subtleSurface,
                borderRadius: radius.sm,
                color: theme.colors.text,
                fontFamily: INPUT_TEXT.fontFamily,
                fontSize: INPUT_TEXT.fontSize,
                minHeight: 72,
                paddingHorizontal: spacing.md,
                paddingTop: spacing.sm,
                textAlignVertical: 'top',
              }}
              value={additionalDetails}
            />
          </View>
        </View>
      ) : null}

      {isSeasonSheetOpen ? (
        <SelectionSheet
          title="Season"
          options={SEASON_OPTIONS}
          value={seasonValue}
          onSelect={(value) => setSelectedSeason(!value || value === 'automatic' ? null : value)}
          onClose={() => setIsSeasonSheetOpen(false)}
        />
      ) : null}
    </View>
  );
}
