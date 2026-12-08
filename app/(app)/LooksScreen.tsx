import { useCallback, useRef, useState } from 'react';
import { View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { WeekPickerModal } from '@/components/week/week-picker-modal';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { spacing } from '@/constants/theme';
import { DEFAULT_LOOKS_FILTER_STATE, type LooksFilterState } from '@/lib/looks-filters';
import { LooksFilterControl } from './LooksFilterControl';
import { LooksFavouritesTab } from './LooksFavouritesTab';
import { LooksHistoryTab } from './LooksHistoryTab';
import { useFavouritesData } from './useFavouritesData';
import { useHistoryActions } from './useHistoryActions';
import { useHistoryData } from './useHistoryData';

// ── Types ──────────────────────────────────────────────────────────────────────

type ActiveTab = 'favourites' | 'history';

// ── Screen ─────────────────────────────────────────────────────────────────────

export function LooksScreen() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('favourites');
  // Filter + sort state is independent per tab (DESIGN.md → Looks) — each
  // tab keeps its own so switching collections never silently resets the
  // other tab's view.
  const [favouritesFilters, setFavouritesFilters] = useState<LooksFilterState>(DEFAULT_LOOKS_FILTER_STATE);
  const [historyFilters, setHistoryFilters] = useState<LooksFilterState>(DEFAULT_LOOKS_FILTER_STATE);
  // Ref guards against duplicate loadMore calls on the same scroll event burst
  const loadingMoreRef = useRef(false);
  // Cancels the previous historyHook.load() (if still in flight) before starting
  // a new one, so a fast re-tap onto the History tab can't let a stale response
  // overwrite whatever the latest tap started.
  const cancelHistoryLoadRef = useRef<(() => void) | null>(null);
  // Set when the user navigates from a gallery tile into Outfit Details.
  // On the focus that follows the return, the tab and gallery position are
  // preserved instead of resetting to Favourites (DESIGN.md → Looks) — the
  // screen stays mounted in the stack, so the ScrollView's offset is kept
  // as long as the tab isn't reset underneath it.
  const returningFromDetailRef = useRef(false);

  const favouritesHook = useFavouritesData();
  const historyHook = useHistoryData();
  const actionsHook = useHistoryActions();

  const markReturningFromDetail = useCallback(() => {
    returningFromDetailRef.current = true;
  }, []);

  // Reset to Favourites + reload on every fresh entry to the screen.
  // favouritesHook.load() returns an isMounted-style cancel function — it
  // must be returned here (not just called) so useFocusEffect actually
  // runs it on defocus/unmount; otherwise a fast re-focus starts an
  // overlapping load whose stale result can win the race.
  useFocusEffect(
    useCallback(() => {
      if (returningFromDetailRef.current) {
        returningFromDetailRef.current = false;
        // Back from a detail push: keep the current tab and gallery
        // position; refresh favourites silently so a removal made from
        // the viewer is reflected. History is untouched by viewing
        // details, so it is neither reset nor re-fetched here.
        return favouritesHook.load();
      }
      setActiveTab('favourites');
      historyHook.resetFetch(); // re-fetch history next time that tab is opened
      return favouritesHook.load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  function handleTabChange(tab: ActiveTab) {
    setActiveTab(tab);
    if (tab === 'history' && !historyHook.historyFetched) {
      cancelHistoryLoadRef.current?.();
      cancelHistoryLoadRef.current = historyHook.load();
    }
  }

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (activeTab !== 'history' || historyHook.historyLoadingMore || !historyHook.historyHasMore) return;
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      const nearEnd = contentOffset.y + layoutMeasurement.height >= contentSize.height - 300;
      if (nearEnd && !loadingMoreRef.current) {
        loadingMoreRef.current = true;
        historyHook.loadMore();
        // Reset guard after a short delay to allow the next batch to settle
        setTimeout(() => { loadingMoreRef.current = false; }, 1000);
      }
    },
    [activeTab, historyHook],
  );

  const filters = activeTab === 'favourites' ? favouritesFilters : historyFilters;
  const setFilters = activeTab === 'favourites' ? setFavouritesFilters : setHistoryFilters;

  return (
    <AppScreen scrollable onScroll={handleScroll} avoidsKeyboard={false}>
      <View style={{ gap: spacing.xl }}>

        {/* Header */}
        <AppText variant="pageTitle" style={{ marginTop: spacing.sm }}>Looks</AppText>

        {/* Segmented control */}
        <SegmentedControl
          options={['favourites', 'history'] as const}
          value={activeTab}
          onChange={handleTabChange}
          displayLabels={{ favourites: 'Favourites', history: 'History' }}
        />

        <LooksFilterControl value={filters} onChange={setFilters} />

        {activeTab === 'favourites' ? (
          <LooksFavouritesTab
            data={favouritesHook}
            filters={favouritesFilters}
            onAddToWeek={actionsHook.setWeekPickerItem}
            onNavigateToDetails={markReturningFromDetail}
          />
        ) : (
          <LooksHistoryTab
            data={historyHook}
            filters={historyFilters}
            onAddToWeek={actionsHook.setWeekPickerItem}
            onNavigateToDetails={markReturningFromDetail}
          />
        )}

      </View>

      <WeekPickerModal
        visible={Boolean(actionsHook.weekPickerItem)}
        onClose={() => actionsHook.setWeekPickerItem(null)}
        onSelectDay={actionsHook.handleAssignToWeek}
      />
    </AppScreen>
  );
}
