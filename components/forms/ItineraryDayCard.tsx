import { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// The summary input is a bare RN TextInput (its borderless, min-height
// shape is this card's own design, not the shared TextInput's labelled
// field) — its text still comes from the role table, the same pattern the
// shared TextInput uses.
const INPUT_TEXT = textRoleStyle('secondaryBody');

type ItineraryDayCardProps = {
  date: string; // YYYY-MM-DD
  summary: string;
  /**
   * Called when the user edits the summary, as (date, summary). The date is
   * part of the contract so the parent can pass its already-stable updater
   * directly instead of wrapping it in an inline arrow per row — an inline
   * arrow is a new function identity on every parent render, and this
   * card's effect depends on the callback, so the old shape re-fired the
   * update on every parent render (the Phase 00 update loop).
   */
  onChangeSummary: (date: string, summary: string) => void;
  onRemove: () => void;
};

// Parses YYYY-MM-DD as local midnight to avoid the date shifting a day
// backward/forward under `new Date(string)`'s UTC-parsing behavior — mirrors
// backend/src/ai/prompts/trips.prompts.ts's parseISODate.
function formatDateLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y!, m! - 1, d!);
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * One editable row for a day extracted from an uploaded itinerary PDF —
 * modeled on AnchorItemCard's mount-guarded local-state-then-onChange-upward
 * pattern. The date itself isn't editable (it's what identifies the day and
 * what generation matches against); only the summary text is.
 */
export function ItineraryDayCard({ date, summary, onChangeSummary, onRemove }: ItineraryDayCardProps) {
  const { theme } = useTheme();
  const [text, setText] = useState(summary);

  const hasMountedRef = useRef(false);
  // Push local edits up to the parent. The parent's updater is a stable
  // useCallback passed directly (see TravelPlannerNewTripScreen), so this
  // effect only fires when the text actually changes.
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    onChangeSummary(date, text);
  }, [text, date, onChangeSummary]);

  // Keep the local text in step when the parent replaces the summary (a new
  // PDF upload replaces the whole itinerary). The state is initialised once
  // from the prop, so without this the card would keep showing the old text.
  // Safe against a loop: the parent's updater bails out when the value is
  // unchanged, so the push-back above is a no-op for a parent-driven change.
  useEffect(() => {
    setText(summary);
  }, [summary]);

  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        gap: spacing.xs,
        padding: spacing.md,
      }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText variant="eyebrow" style={{ color: theme.colors.accent }}>
          {formatDateLabel(date)}
        </AppText>
        <PressableScale accessibilityLabel={`Remove ${formatDateLabel(date)}`} accessibilityRole="button" hitSlop={11} onPress={onRemove}>
          <AppIcon color={theme.colors.subtleText} name="close" size={18} />
        </PressableScale>
      </View>
      <TextInput
        multiline
        onChangeText={setText}
        placeholderTextColor={theme.colors.subtleText}
        style={{
          color: theme.colors.text,
          fontFamily: INPUT_TEXT.fontFamily,
          fontSize: INPUT_TEXT.fontSize,
          minHeight: 36,
          textAlignVertical: 'top',
        }}
        value={text}
      />
    </View>
  );
}
