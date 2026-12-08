import { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { DestinationResult, DestinationType } from '@/services/destination';
import { destinationService } from '@/services/destination';

// The destination input is a bare RN TextInput (its 48pt bordered row with
// an inline spinner is this form's own design, not the shared TextInput's
// labelled field) — its text still comes from the role table, the same
// pattern the shared TextInput uses.
const INPUT_TEXT = textRoleStyle('body');

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 300;

const TYPE_LABEL: Record<DestinationType, string> = {
  city: 'City',
  region: 'Region',
  country: 'Country',
  place: 'Place',
};

type Props = {
  value: DestinationResult | null;
  onChange: (value: DestinationResult | null) => void;
};

export function DestinationAutocomplete({ value, onChange }: Props) {
  const { theme } = useTheme();
  const [inputText, setInputText] = useState(value?.label ?? '');
  const [results, setResults] = useState<DestinationResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  // Prevent the blur handler from closing the dropdown while the user is
  // pressing a result row.
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync label into the input when a value is set externally (e.g. form reset).
  useEffect(() => {
    if (value !== null) {
      setInputText(value.label);
    }
  }, [value]);

  // Debounced search — only fires when there is no confirmed selection.
  useEffect(() => {
    if (value !== null || inputText.length < MIN_QUERY_LENGTH) {
      if (inputText.length < MIN_QUERY_LENGTH) {
        setResults([]);
        setIsOpen(false);
      }
      return;
    }

    const timer = setTimeout(async () => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await destinationService.search(inputText);
        setResults(data);
        setIsOpen(data.length > 0);
      } catch {
        setError('Could not load suggestions. Check your connection.');
        setIsOpen(true); // keep dropdown open so error is visible
      } finally {
        setIsLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [inputText, value]);

  function handleChangeText(text: string) {
    setInputText(text);
    // Clear any prior selection so the search effect re-runs.
    if (value !== null) onChange(null);
  }

  function handleSelect(result: DestinationResult) {
    // Cancel the pending blur-close before updating state.
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    setInputText(result.label);
    setResults([]);
    setIsOpen(false);
    onChange(result);
  }

  function handleBlur() {
    setIsFocused(false);
    // Short delay lets a tap on a result row register before the dropdown hides.
    blurTimerRef.current = setTimeout(() => setIsOpen(false), 200);
  }

  function handleDropdownTouchStart() {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
  }

  const borderColor = error
    ? theme.colors.danger
    : isFocused
    ? theme.colors.accent
    : theme.colors.border;

  return (
    <View>
      {/* Input row */}
      <View
        style={{
          alignItems: 'center',
          backgroundColor: theme.colors.surface,
          borderColor,
          borderRadius: radius.lg,
          borderWidth: 1,
          flexDirection: 'row',
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
        }}>
        <TextInput
          autoCapitalize="words"
          autoCorrect={false}
          placeholder="City, country, or region"
          placeholderTextColor={theme.colors.subtleText}
          value={inputText}
          onChangeText={handleChangeText}
          onFocus={() => {
            setIsFocused(true);
            if (results.length > 0 && value === null) setIsOpen(true);
          }}
          onBlur={handleBlur}
          style={{
            color: theme.colors.text,
            flex: 1,
            fontFamily: INPUT_TEXT.fontFamily,
            fontSize: INPUT_TEXT.fontSize,
            paddingVertical: 2,
          }}
        />
        {isLoading ? (
          <VestureOrbit size="small" accessibilityLabel="Searching destinations" />
        ) : null}
      </View>

      {/* Dropdown */}
      {isOpen ? (
        <View
          onTouchStart={handleDropdownTouchStart}
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: radius.lg,
            borderWidth: 1,
            marginTop: spacing.xs,
            overflow: 'hidden',
          }}>
          {error ? (
            <View style={{ padding: spacing.md }}>
              <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{error}</AppText>
            </View>
          ) : results.length === 0 ? (
            <View style={{ padding: spacing.md }}>
              <AppText tone="muted" variant="secondaryBody">
                No results for &ldquo;{inputText}&rdquo;
              </AppText>
            </View>
          ) : (
            results.map((result, index) => (
              // Raw Pressable, deliberately: the row's pressed-state
              // background highlight is its feedback, and PressableScale
              // cannot express a pressed background (its style lands on
              // the inner Animated.View, not the Pressable). Same documented
              // exception as starting-piece-entry-options.
              <Pressable
                key={result.id}
                accessibilityLabel={result.label}
                accessibilityRole="button"
                onPress={() => handleSelect(result)}
                style={({ pressed }) => ({
                  backgroundColor: pressed ? theme.colors.subtleSurface : 'transparent',
                  borderTopColor: theme.colors.border,
                  borderTopWidth: index === 0 ? 0 : 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm + 2,
                })}>
                <AppText
                  numberOfLines={1}
                  variant="body"
                  style={{ flex: 1, marginRight: spacing.sm }}>
                  {result.label}
                </AppText>
                <View
                  style={{
                    backgroundColor: theme.colors.subtleSurface,
                    borderRadius: radius.pill,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: 3,
                  }}>
                  <AppText variant="eyebrow" tone="muted">
                    {TYPE_LABEL[result.type]}
                  </AppText>
                </View>
              </Pressable>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}
