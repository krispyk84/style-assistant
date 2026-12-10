import { TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// The editable value matches the read-only value's `secondaryBody` role
// (family/size only -- no lineHeight on a single-line TextInput, see
// text-input.tsx).
const VALUE_TEXT = textRoleStyle('secondaryBody');

// ── A single label/value wardrobe property row ──────────────────────────────
//
// Replaces the old eyebrow-label-over-boxed-input and pill-selector-row
// patterns across Add to Closet and Closet Item Detail. Shared by both so
// capture, review and detail read as one system (DESIGN.md's wardrobe
// capture/detail redesign). One row, one hairline bottom divider — never a
// bordered box. Three interaction modes:
//   - read-only (no onPress, no onChangeText): a plain label/value pair.
//   - tappable (onPress given): opens a SelectionSheet or similar surface,
//     shown with a trailing chevron.
//   - editable (onChangeText given): an inline, borderless TextInput.

type Props = {
  label: string;
  value?: string | null;
  placeholder?: string;
  onPress?: () => void;
  onChangeText?: (text: string) => void;
  keyboardType?: 'default' | 'url' | 'numeric';
  autoCapitalize?: 'none' | 'sentences' | 'words';
  returnKeyType?: 'next' | 'done' | 'go';
  onSubmitEditing?: () => void;
  last?: boolean;
};

export function PropertyRow({
  label,
  value,
  placeholder,
  onPress,
  onChangeText,
  keyboardType = 'default',
  autoCapitalize = 'sentences',
  returnKeyType,
  onSubmitEditing,
  last = false,
}: Props) {
  const { theme } = useTheme();

  const row = (
    <View
      style={{
        alignItems: 'center',
        borderBottomColor: theme.colors.border,
        borderBottomWidth: last ? 0 : 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        minHeight: 48,
        paddingVertical: spacing.sm,
      }}>
      <AppText variant="secondaryBody" tone="muted">{label}</AppText>

      {onChangeText ? (
        <TextInput
          value={value ?? ''}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.subtleText}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          style={{
            color: theme.colors.text,
            flex: 1,
            fontFamily: VALUE_TEXT.fontFamily,
            fontSize: VALUE_TEXT.fontSize,
            marginLeft: spacing.md,
            paddingVertical: 0,
            textAlign: 'right',
          }}
        />
      ) : (
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, marginLeft: spacing.md }}>
          <AppText
            variant="secondaryBody"
            numberOfLines={1}
            style={{
              color: value ? theme.colors.text : theme.colors.subtleText,
              flexShrink: 1,
              textAlign: 'right',
            }}>
            {value || placeholder || '—'}
          </AppText>
          {onPress ? <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} /> : null}
        </View>
      )}
    </View>
  );

  if (!onPress) return row;

  return (
    <PressableScale onPress={onPress} scaleOnPress={false} accessibilityRole="button" accessibilityLabel={`${label}: ${value || 'not set'}`}>
      {row}
    </PressableScale>
  );
}
