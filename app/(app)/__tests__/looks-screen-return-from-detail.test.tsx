// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

// Project Swiss Package 07 — return behaviour (#60, AC 3, building on
// Package 01). Dismissing Outfit Details returns to the gallery with the
// active segment and its filters intact: the focus that follows a detail
// push neither resets the tab to Favourites nor wipes History (which is
// what would lose the ScrollView's offset — the screen itself stays
// mounted in the stack). Favourites refresh silently on that return so a
// removal made on the detail (D04 "Remove from favourites") is reflected.
// A genuinely fresh entry still resets to Favourites. Logic-level only —
// the actual scroll offset needs the physical-device check.

const state = vi.hoisted(() => ({
  focus: null as null | (() => void | (() => void)),
  favouritesLoad: vi.fn(() => () => {}),
  historyLoad: vi.fn(() => () => {}),
  resetFetch: vi.fn(),
  favouritesProps: null as null | { onNavigateToDetails: () => void; filters: unknown },
  historyProps: null as null | { onNavigateToDetails: () => void; filters: unknown },
  filterOnChange: null as null | ((value: unknown) => void),
}));

vi.mock('react-native', () => ({ View: (props: { children?: unknown }) => <div>{props.children as never}</div> }));
vi.mock('expo-router', () => ({ useFocusEffect: (cb: () => void) => { state.focus = cb; } }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('@/components/week/week-picker-modal', () => ({ WeekPickerModal: () => null }));
vi.mock('@/components/ui/app-screen', () => ({ AppScreen: (props: { children?: unknown }) => <div>{props.children as never}</div> }));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <span>{props.children as never}</span> }));
vi.mock('@/components/ui/compact-nav-bar', () => ({ CompactNavBar: () => null }));
vi.mock('@/components/ui/segmented-control', () => ({
  SegmentedControl: (props: { onChange: (v: string) => void }) => (
    <button onClick={() => props.onChange('history')}>to-history</button>
  ),
}));
vi.mock('@/hooks/use-compact-nav', () => ({ useCompactNav: () => ({ visible: false, onHeaderLayout: vi.fn(), reportOffset: vi.fn() }) }));
vi.mock('@/app/(app)/LooksFilterControl', () => ({
  LooksFilterControl: (props: { onChange: (v: unknown) => void }) => {
    state.filterOnChange = props.onChange;
    return null;
  },
}));
vi.mock('@/app/(app)/LooksFavouritesTab', () => ({
  LooksFavouritesTab: (props: NonNullable<typeof state.favouritesProps>) => {
    state.favouritesProps = props;
    return <div data-testid="favourites-tab" />;
  },
}));
vi.mock('@/app/(app)/LooksHistoryTab', () => ({
  LooksHistoryTab: (props: NonNullable<typeof state.historyProps>) => {
    state.historyProps = props;
    return <div data-testid="history-tab" />;
  },
}));
vi.mock('@/app/(app)/useFavouritesData', () => ({ useFavouritesData: () => ({ load: state.favouritesLoad }) }));
vi.mock('@/app/(app)/useHistoryData', () => ({
  useHistoryData: () => ({ load: state.historyLoad, resetFetch: state.resetFetch, historyFetched: false, historyLoadingMore: false, historyHasMore: false, loadMore: vi.fn() }),
}));
vi.mock('@/app/(app)/useHistoryActions', () => ({ useHistoryActions: () => ({ weekPickerItem: null, setWeekPickerItem: vi.fn(), handleAssignToWeek: vi.fn() }) }));

const { LooksScreen } = await import('@/app/(app)/LooksScreen');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.focus = null;
});

function focus() {
  act(() => {
    state.focus!();
  });
}

describe('LooksScreen — returning from Outfit Details', () => {
  it('keeps the History segment and its filter after a detail round trip', () => {
    render(<LooksScreen />);
    focus(); // fresh entry
    expect(screen.getAllByTestId('favourites-tab').length).toBe(1);

    fireEvent.click(screen.getAllByText('to-history')[0]!);
    expect(screen.getByTestId('history-tab')).toBeTruthy();
    const filtered = { tier: 'smart-casual', season: 'all', sort: 'newest' };
    act(() => state.filterOnChange!(filtered));
    expect(state.historyProps!.filters).toEqual(filtered);

    state.resetFetch.mockClear();
    state.favouritesLoad.mockClear();
    act(() => state.historyProps!.onNavigateToDetails()); // tile tapped → detail pushed
    focus(); // detail dismissed

    expect(screen.getByTestId('history-tab')).toBeTruthy();
    expect(screen.queryByTestId('favourites-tab')).toBeNull();
    expect(state.historyProps!.filters).toEqual(filtered);
    expect(state.resetFetch).not.toHaveBeenCalled();
    // Favourites are refreshed silently (a removal on the detail shows up).
    expect(state.favouritesLoad).toHaveBeenCalledTimes(1);
  });

  it('a removal on a favourite’s detail is picked up on return, without resetting the tab', () => {
    render(<LooksScreen />);
    focus();
    state.favouritesLoad.mockClear();
    act(() => state.favouritesProps!.onNavigateToDetails());
    focus();
    expect(screen.getByTestId('favourites-tab')).toBeTruthy();
    expect(state.favouritesLoad).toHaveBeenCalledTimes(1);
    expect(state.resetFetch).toHaveBeenCalledTimes(1); // only the initial fresh entry
  });

  it('a fresh entry (no detail push) still resets to Favourites', () => {
    render(<LooksScreen />);
    focus();
    fireEvent.click(screen.getAllByText('to-history')[0]!);
    expect(screen.getByTestId('history-tab')).toBeTruthy();
    focus(); // e.g. tab re-entry, not a return from detail
    expect(screen.getByTestId('favourites-tab')).toBeTruthy();
  });

  it('the preservation flag is one-shot: the return consumes it', () => {
    render(<LooksScreen />);
    focus();
    fireEvent.click(screen.getAllByText('to-history')[0]!);
    act(() => state.historyProps!.onNavigateToDetails());
    focus(); // return — preserved
    expect(screen.getByTestId('history-tab')).toBeTruthy();
    focus(); // a later fresh entry — reset
    expect(screen.getByTestId('favourites-tab')).toBeTruthy();
  });
});
