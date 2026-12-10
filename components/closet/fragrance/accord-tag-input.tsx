import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { useTheme } from '@/contexts/theme-context';
import { radius, spacing } from '@/constants/theme';

// The tag input is a bare RN TextInput (its 48pt bordered shape is this
// form's own design, not the shared TextInput's labelled field) — its text
// still comes from the role table, the same pattern the shared TextInput uses.
const INPUT_TEXT = textRoleStyle('body');

type AccordTagInputProps = {
  value: string[];
  onChange: (value: string[]) => void;
};

/** Free-text accord entry ("Citrus", "Leather", ...) — equal weighting on save, no fine-grained weight UI (see lib/fragrance-form-mappers.ts's accordNamesToAccords). */
export function AccordTagInput({ value, onChange }: AccordTagInputProps) {
  const { theme } = useTheme();
  const [draft, setDraft] = useState('');

  function commitDraft() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (!value.some((v) => v.toLowerCase() === trimmed.toLowerCase())) {
      onChange([...value, trimmed]);
    }
    setDraft('');
  }

  function removeAt(index: number) {
    onChange(value.filter((_, i) => i !== index));
  }

  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="label" tone="muted">Main Accords</AppText>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={commitDraft}
          placeholder="e.g. Citrus, Amber, Leather"
          placeholderTextColor={theme.colors.subtleText}
          returnKeyType="done"
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: radius.lg,
            borderWidth: 1,
            color: theme.colors.text,
            flex: 1,
            fontFamily: INPUT_TEXT.fontFamily,
            fontSize: INPUT_TEXT.fontSize,
            minHeight: 48,
            paddingHorizontal: spacing.md,
          }}
        />
        <PressableScale
          accessibilityLabel="Add accord"
          accessibilityRole="button"
          onPress={commitDraft}
          disabled={!draft.trim()}
          containerStyle={{ opacity: draft.trim() ? 1 : 0.5 }}
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.subtleSurface,
            borderColor: theme.colors.border,
            borderRadius: radius.pill,
            borderWidth: 1,
            justifyContent: 'center',
            width: 48,
          }}>
          <AppIcon color={theme.colors.accent} name="add" size={18} />
        </PressableScale>
      </View>
      {value.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {value.map((accord, index) => (
            <PressableScale
              key={`${accord}-${index}`}
              accessibilityLabel={`Remove ${accord}`}
              accessibilityRole="button"
              onPress={() => removeAt(index)}
              style={{
                alignItems: 'center',
                backgroundColor: theme.colors.accent,
                borderRadius: radius.pill,
                flexDirection: 'row',
                gap: 6,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.xs,
              }}>
              <AppText variant="label" style={{ color: theme.colors.inverseText }}>{accord}</AppText>
              <AppIcon color={theme.colors.inverseText} name="close" size={12} />
            </PressableScale>
          ))}
        </View>
      ) : null}
    </View>
  );
}
