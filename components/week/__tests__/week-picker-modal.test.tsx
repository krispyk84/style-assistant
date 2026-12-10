// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// ── What this file is ───────────────────────────────────────────────────────
//
// Regression tests for the WeekPickerModal effect loop (Phase 00 defect 1,
// fixed in Phase 04): `getNextSevenDays()` builds a fresh array on every
// call, and that array was an effect dependency, so the hydrate effect
// re-ran on every render and cleared the "Replace planned outfit?"
// confirmation the instant it opened. The fix memoizes the day window per
// open, so the effect only runs when the modal opens. These tests pin the
// behaviour the loop broke: the confirmation appears on an occupied day,
// stays visible across re-renders until the user acts, Yes replaces,
// No cancels, an open day selects directly, and Cancel closes without
// selecting.
//
// Presentation note (Phase 05B): the modal now presents through the
// canonical BottomSheetModal with PressableScale day rows (was a hand-rolled
// centered Modal + raw Pressables). The mocks below reflect that — the
// behaviour these tests pin is unchanged.

const mockLoadWeekPlan = vi.fn();

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as any}</div>,
  ScrollView: (props: { children?: unknown }) => <div>{props.children as any}</div>,
  useWindowDimensions: () => ({ height: 800, width: 375 }),
}));

vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { visible: boolean; children?: unknown }) =>
    props.visible ? <div>{props.children as any}</div> : null,
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void }) => (
    <button
      onClick={(e) => {
        e.stopPropagation();
        props.onPress?.();
      }}>
      {props.children as any}
    </button>
  ),
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#C83B32',
        border: '#E5E5EA',
        mutedText: '#6E6E73',
        subtleText: '#8E8E93',
        surface: '#FFFFFF',
        text: '#1C1C1E',
      },
    },
  }),
}));

vi.mock('@/lib/week-plan-storage', async () => {
  const weekDays = await import('@/lib/week-days');
  return {
    getNextSevenDays: weekDays.getNextSevenDays,
    loadWeekPlan: mockLoadWeekPlan,
  };
});
vi.mock('@/services/weather/current-weather-service', () => ({
  loadNextSevenDayForecast: () => Promise.resolve([]),
}));
vi.mock('@/hooks/use-app-session', () => ({
  useAppSession: () => ({ profile: { temperatureUnit: 'C' } }),
}));
vi.mock('@/lib/crashlytics', () => ({ recordError: vi.fn() }));
vi.mock('@/lib/temperature-format', () => ({ formatTemperatureRange: () => '' }));
vi.mock('@/lib/outfit-utils', () => ({ formatTierLabel: (tier: string) => tier }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/app-text', () => ({
  // A span per AppText (not a fragment): each text is its own element, as
  // RN's <Text> is — otherwise sibling AppTexts merge into one text node
  // and getByText can never match either string exactly.
  AppText: (props: { children?: unknown }) => <span>{props.children as any}</span>,
}));
vi.mock('@/components/ui/section-header', () => ({
  SectionHeader: (props: { title?: string; subtitle?: string }) => (
    <div>
      <div>{props.title}</div>
      {props.subtitle ? <div>{props.subtitle}</div> : null}
    </div>
  ),
}));
vi.mock('@/components/ui/remote-image-panel', () => ({ RemoteImagePanel: () => null }));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label?: string; onPress?: () => void }) => (
    <button
      onClick={(e) => {
        e.stopPropagation();
        props.onPress?.();
      }}>
      {props.label}
    </button>
  ),
}));

const { WeekPickerModal } = await import('@/components/week/week-picker-modal');
const { getNextSevenDays } = await import('@/lib/week-days');

function assignedOutfitForToday() {
  const today = getNextSevenDays()[0]!;
  return {
    dayKey: today.dayKey,
    dayLabel: today.dayLabel,
    requestId: 'req-1',
    assignedAt: new Date().toISOString(),
    input: {},
    recommendation: { title: 'Stone bomber, styled', tier: 'casual', sketchImageUrl: null },
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('WeekPickerModal — replace confirmation', () => {
  it('shows the replace confirmation when an occupied day is tapped', async () => {
    mockLoadWeekPlan.mockResolvedValue([assignedOutfitForToday()]);
    render(<WeekPickerModal visible onClose={vi.fn()} onSelectDay={vi.fn()} />);

    await screen.findByText('Assigned');
    fireEvent.click(screen.getByText('Assigned'));

    expect(screen.getByText('Replace planned outfit?')).toBeTruthy();
    expect(screen.getByText('Stone bomber, styled')).toBeTruthy();
  });

  it('keeps the confirmation visible across re-renders until the user acts', async () => {
    mockLoadWeekPlan.mockResolvedValue([assignedOutfitForToday()]);
    const onClose = vi.fn();
    const onSelectDay = vi.fn();
    const { rerender } = render(<WeekPickerModal visible onClose={onClose} onSelectDay={onSelectDay} />);

    await screen.findByText('Assigned');
    fireEvent.click(screen.getByText('Assigned'));
    expect(screen.getByText('Replace planned outfit?')).toBeTruthy();

    // A re-render with identical props must not clear the confirmation —
    // this is exactly what the old effect loop did (fresh `days` identity
    // on every render re-ran the effect, which reset the candidate).
    rerender(<WeekPickerModal visible onClose={onClose} onSelectDay={onSelectDay} />);
    expect(screen.getByText('Replace planned outfit?')).toBeTruthy();
    expect(onSelectDay).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Yes replaces: calls onSelectDay with the occupied day', async () => {
    const today = assignedOutfitForToday();
    mockLoadWeekPlan.mockResolvedValue([today]);
    const onSelectDay = vi.fn();
    render(<WeekPickerModal visible onClose={vi.fn()} onSelectDay={onSelectDay} />);

    await screen.findByText('Assigned');
    fireEvent.click(screen.getByText('Assigned'));
    fireEvent.click(screen.getByText('Yes'));

    expect(onSelectDay).toHaveBeenCalledTimes(1);
    expect(onSelectDay).toHaveBeenCalledWith(today.dayKey, today.dayLabel);
  });

  it('No cancels: returns to the day list without selecting', async () => {
    mockLoadWeekPlan.mockResolvedValue([assignedOutfitForToday()]);
    const onSelectDay = vi.fn();
    render(<WeekPickerModal visible onClose={vi.fn()} onSelectDay={onSelectDay} />);

    await screen.findByText('Assigned');
    fireEvent.click(screen.getByText('Assigned'));
    expect(screen.getByText('Replace planned outfit?')).toBeTruthy();

    fireEvent.click(screen.getByText('No'));

    expect(screen.queryByText('Replace planned outfit?')).toBeNull();
    expect(screen.getByText('Add to week')).toBeTruthy();
    expect(onSelectDay).not.toHaveBeenCalled();
  });

  it('tapping an open day selects it directly, with no confirmation', async () => {
    mockLoadWeekPlan.mockResolvedValue([assignedOutfitForToday()]);
    const onSelectDay = vi.fn();
    render(<WeekPickerModal visible onClose={vi.fn()} onSelectDay={onSelectDay} />);

    // Wait for hydration first: before `loadWeekPlan` resolves every row
    // reads "Open", so the first "Open" would be today's (assigned) row.
    await screen.findByText('Assigned');
    // Six of the seven days are open — take the first.
    const openRows = screen.getAllByText('Open');
    fireEvent.click(openRows[0]!);

    expect(screen.queryByText('Replace planned outfit?')).toBeNull();
    expect(onSelectDay).toHaveBeenCalledTimes(1);
    const [dayKey] = onSelectDay.mock.calls[0] as [string, string];
    expect(dayKey).not.toBe(assignedOutfitForToday().dayKey);
  });

  it('Cancel closes without selecting anything', async () => {
    mockLoadWeekPlan.mockResolvedValue([]);
    const onClose = vi.fn();
    const onSelectDay = vi.fn();
    render(<WeekPickerModal visible onClose={onClose} onSelectDay={onSelectDay} />);

    await screen.findByText('Add to week');
    fireEvent.click(screen.getByText('Cancel'));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSelectDay).not.toHaveBeenCalled();
  });
});
