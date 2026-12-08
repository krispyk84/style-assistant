import { useState } from 'react';
import { TextInput as RNTextInput, View, type TextInputProps as RNTextInputProps } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// Typed text takes the `body` role's family/size. lineHeight is deliberately
// not applied -- on iOS a lineHeight on a single-line TextInput shifts the
// glyphs off the vertical centre.
const INPUT_TEXT = textRoleStyle('body');

type TextInputProps = {
  label?: string;
  error?: string;
  secureTextEntry?: boolean;
} & Omit<RNTextInputProps, 'style'>;

/**
 * Themed text input that matches the app's visual language.
 * Supports label, error message, and password reveal toggle.
 */
export function TextInput({ label, error, secureTextEntry = false, ...rest }: TextInputProps) {
  const { theme } = useTheme();
  const [isFocused, setIsFocused] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);

  return (
    <View style={{ gap: spacing.xs }}>
      {label ? (
        <AppText variant="label" tone="muted">
          {label}
        </AppText>
      ) : null}
      <View
        style={{
          alignItems: 'center',
          backgroundColor: theme.colors.surface,
          borderColor: error ? theme.colors.danger : isFocused ? theme.colors.accent : theme.colors.border,
          borderRadius: radius.sm,
          borderWidth: 1,
          flexDirection: 'row',
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
        }}>
        <RNTextInput
          {...rest}
          autoCapitalize={rest.autoCapitalize ?? 'none'}
          autoCorrect={rest.autoCorrect ?? false}
          placeholderTextColor={theme.colors.subtleText}
          secureTextEntry={secureTextEntry && !isRevealed}
          style={{
            color: theme.colors.text,
            flex: 1,
            fontFamily: INPUT_TEXT.fontFamily,
            fontSize: INPUT_TEXT.fontSize,
            paddingVertical: 2,
          }}
          onBlur={(e) => {
            setIsFocused(false);
            rest.onBlur?.(e);
          }}
          onFocus={(e) => {
            setIsFocused(true);
            rest.onFocus?.(e);
          }}
        />
        {secureTextEntry ? (
          <PressableScale
            onPress={() => setIsRevealed((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={isRevealed ? 'Hide password' : 'Show password'}
            hitSlop={13}>
            <AppIcon
              color={theme.colors.subtleText}
              name={isRevealed ? 'eye-off' : 'eye'}
              size={18}
            />
          </PressableScale>
        ) : null}
      </View>
      {error ? (
        <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{error}</AppText>
      ) : null}
    </View>
  );
}
