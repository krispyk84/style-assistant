import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// The inline "+ Add something else" entry types at the chips' own `label`
// size so it reads as one more chip (family/size only -- no lineHeight on a
// single-line TextInput).
const CUSTOM_ENTRY_TEXT = textRoleStyle('label');

// ── Card wrapper ──────────────────────────────────────────────────────────────

export function Card({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        gap: spacing.lg,
        padding: spacing.lg,
      }}>
      {children}
    </View>
  );
}

// ── Field label ───────────────────────────────────────────────────────────────

export function FieldLabel({ children }: { children: string }) {
  return (
    <AppText variant="label" tone="muted" style={{ marginBottom: spacing.xs }}>
      {children}
    </AppText>
  );
}

// ── Multi-select chip grid ────────────────────────────────────────────────────
// Genericized from a trip-purpose-specific component: values are plain
// strings, so it doubles as the "What will you be doing?" activity picker
// (with an optional "+ Add something else" custom-entry affordance) as well
// as any other chip-based multi-select.

type ChipGridProps = {
  options: readonly string[];
  values: string[];
  onChange: (v: string) => void;
  /** When provided, renders a trailing "+ Add something else" chip that reveals an inline text entry. */
  onAddCustom?: (value: string) => void;
};

export function ChipGrid({ options, values, onChange, onAddCustom }: ChipGridProps) {
  const { theme } = useTheme();
  const [isAddingCustom, setIsAddingCustom] = useState(false);
  const [customText, setCustomText] = useState('');

  function submitCustom() {
    const trimmed = customText.trim();
    if (trimmed) onAddCustom?.(trimmed);
    setCustomText('');
    setIsAddingCustom(false);
  }

  // Values the caller added via onAddCustom (or that arrived from elsewhere,
  // e.g. a legacy stored purpose) don't appear in `options` — render them too,
  // always active, so they're visible and can be tapped off again.
  const customValues = values.filter((v) => !options.includes(v));

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {[...options, ...customValues].map((opt) => {
        const active = values.includes(opt);
        return (
          <PressableScale
            key={opt}
            accessibilityLabel={opt}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt)}
            style={{
              backgroundColor: active ? theme.colors.text : theme.colors.subtleSurface,
              borderRadius: radius.pill,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm - 2,
            }}>
            <AppText variant="label" style={{ color: active ? theme.colors.inverseText : theme.colors.subtleText }}>
              {opt}
            </AppText>
          </PressableScale>
        );
      })}
      {onAddCustom ? (
        isAddingCustom ? (
          <TextInput
            autoFocus
            value={customText}
            onChangeText={setCustomText}
            onSubmitEditing={submitCustom}
            onBlur={submitCustom}
            placeholder="Add something else…"
            placeholderTextColor={theme.colors.subtleText}
            returnKeyType="done"
            style={{
              backgroundColor: theme.colors.subtleSurface,
              borderRadius: radius.pill,
              color: theme.colors.text,
              fontFamily: CUSTOM_ENTRY_TEXT.fontFamily,
              fontSize: CUSTOM_ENTRY_TEXT.fontSize,
              minWidth: 160,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm - 2,
            }}
          />
        ) : (
          <PressableScale
            accessibilityLabel="Add something else"
            accessibilityRole="button"
            onPress={() => setIsAddingCustom(true)}
            style={{
              backgroundColor: 'transparent',
              borderColor: theme.colors.border,
              borderRadius: radius.pill,
              borderWidth: 1,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm - 2,
            }}>
            <AppText variant="label" tone="subtle">
              + Add something else
            </AppText>
          </PressableScale>
        )
      ) : null}
    </View>
  );
}
