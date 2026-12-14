import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { AppIcon } from '@/components/ui/app-icon';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import {
  buildLooksFilterSummary,
  countActiveLooksFilters,
  DEFAULT_LOOKS_FILTER_STATE,
  LOOKS_SEASON_FILTER_OPTIONS,
  LOOKS_SORT_OPTIONS,
  LOOKS_TIER_FILTER_OPTIONS,
  type LooksFilterState,
} from '@/lib/looks-filters';

// ── One restrained filter control for Looks (WP2) ────────────────────────────
//
// Replaces the two rows of pill filters (formality + season) that sat
// above the gallery. A single Filter action opens one selection sheet
// holding Formality, Season, and Sort (Newest / Oldest first); the
// control keeps the active filters visible as a concise summary
// (e.g. "2 — Smart casual · Winter") with a Clear action, so the user
// never wonders why outfits disappeared (ChatGPT advisory, adopted —
// DESIGN.md → Looks). The Filter action itself signals active filters
// with an ink fill; at the defaults it is an unfilled outline.
// Selections apply immediately and the sheet stays open, so formality,
// season, and sort can all be set in one visit; dismiss via the drag
// handle or backdrop. Filter state is owned by LooksScreen, independent
// per tab — this control is stateless apart from whether its sheet is open.

type LooksFilterControlProps = {
  value: LooksFilterState;
  onChange: (next: LooksFilterState) => void;
  /**
   * `full` (default) — the Filter action plus the active-filter summary and
   * Clear, as it sits under the Looks header. `compact` — the Filter action
   * alone, for the compact persistent bar shown once the header has
   * scrolled away (Project Swiss Package 01 / #56); it opens the same
   * restrained sheet (DNT-R6), and the summary stays in the header.
   */
  variant?: 'full' | 'compact';
};

export function LooksFilterControl({ value, onChange, variant = 'full' }: LooksFilterControlProps) {
  const { theme } = useTheme();
  const [sheetOpen, setSheetOpen] = useState(false);
  const activeCount = countActiveLooksFilters(value);
  const summary = buildLooksFilterSummary(value);
  const isActive = activeCount > 0;

  return (
    <View>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.md }}>
        <PressableScale
          onPress={() => setSheetOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={isActive ? `Filter, ${activeCount} active` : 'Filter'}
          accessibilityState={{ selected: isActive }}
          style={{
            backgroundColor: isActive ? theme.colors.text : 'transparent',
            borderColor: isActive ? theme.colors.text : theme.colors.border,
            borderRadius: radius.pill,
            borderWidth: 1,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.xs,
          }}>
          <AppText variant="label" style={{ color: isActive ? theme.colors.inverseText : theme.colors.mutedText }}>
            Filter
          </AppText>
        </PressableScale>
        {summary && variant === 'full' ? (
          <>
            <AppText variant="metadata" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
              {summary}
            </AppText>
            <PressableScale
              onPress={() => onChange(DEFAULT_LOOKS_FILTER_STATE)}
              accessibilityRole="button"
              accessibilityLabel="Clear filters"
              hitSlop={8}>
              <AppText variant="label" style={{ color: theme.colors.danger }}>
                Clear
              </AppText>
            </PressableScale>
          </>
        ) : null}
      </View>
      {sheetOpen ? (
        <LooksFilterSheet value={value} onChange={onChange} onClose={() => setSheetOpen(false)} />
      ) : null}
    </View>
  );
}

// ── Sheet ────────────────────────────────────────────────────────────────────
//
// The parent mounts this component only while the sheet is open and
// unmounts it in `onClose`, so the sheet keeps a local `visible` flag
// and reports `onClose` only from `onDismissed` — after the exit
// animation — rather than being torn down mid-slide (the
// SuggestedPieceSheet pattern, same as WeekDayActionsSheet and
// LooksGalleryItemMenu). Selections are plain state updates, not native
// presentations, so they apply immediately with no deferred action.

type LooksFilterSheetProps = {
  value: LooksFilterState;
  onChange: (next: LooksFilterState) => void;
  onClose: () => void;
};

function LooksFilterSheet({ value, onChange, onClose }: LooksFilterSheetProps) {
  const { theme } = useTheme();
  const [visible, setVisible] = useState(true);
  const activeCount = countActiveLooksFilters(value);

  return (
    <BottomSheetModal
      visible={visible}
      onClose={() => setVisible(false)}
      onDismissed={onClose}
      accessibilityLabel="Filters">
      <View style={{ gap: spacing.lg, paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        <AppText variant="itemTitle">Filters</AppText>
        <LooksFilterSection
          title="Formality"
          options={LOOKS_TIER_FILTER_OPTIONS}
          selected={value.tier}
          onSelect={(tier) => onChange({ ...value, tier })}
        />
        <LooksFilterSection
          title="Season"
          options={LOOKS_SEASON_FILTER_OPTIONS}
          selected={value.season}
          onSelect={(season) => onChange({ ...value, season })}
        />
        <LooksFilterSection
          title="Sort"
          options={LOOKS_SORT_OPTIONS}
          selected={value.sort}
          onSelect={(sort) => onChange({ ...value, sort })}
        />
        {activeCount ? (
          <PressableScale
            scaleOnPress={false}
            accessibilityRole="button"
            accessibilityLabel="Clear filters"
            onPress={() => onChange(DEFAULT_LOOKS_FILTER_STATE)}
            style={{
              alignItems: 'center',
              borderTopColor: theme.colors.border,
              borderTopWidth: 1,
              flexDirection: 'row',
              gap: spacing.md,
              paddingVertical: spacing.md,
            }}>
            <AppIcon name="close" size={18} color={theme.colors.danger} />
            <AppText variant="label" style={{ color: theme.colors.danger }}>
              Clear filters
            </AppText>
          </PressableScale>
        ) : null}
      </View>
    </BottomSheetModal>
  );
}

// ── One single-select group inside the sheet ─────────────────────────────────

type LooksFilterSectionProps<T extends string> = {
  title: string;
  options: readonly { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
};

function LooksFilterSection<T extends string>({ title, options, selected, onSelect }: LooksFilterSectionProps<T>) {
  const { theme } = useTheme();

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="eyebrow" tone="muted">
        {title}
      </AppText>
      <View>
        {options.map((option, index) => {
          const isSelected = option.value === selected;
          return (
            <PressableScale
              key={option.value}
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: isSelected }}
              onPress={() => onSelect(option.value)}
              style={{
                alignItems: 'center',
                borderTopColor: theme.colors.border,
                borderTopWidth: index === 0 ? 0 : 1,
                flexDirection: 'row',
                gap: spacing.md,
                paddingVertical: spacing.sm,
              }}>
              <AppText variant="label" style={isSelected ? undefined : { color: theme.colors.mutedText }}>
                {option.label}
              </AppText>
              <View style={{ flex: 1 }} />
              {isSelected ? <AppIcon name="check" size={18} color={theme.colors.text} /> : null}
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}
