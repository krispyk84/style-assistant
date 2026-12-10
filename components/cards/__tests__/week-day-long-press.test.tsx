// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { ClosetWeekPlanItem } from '@/lib/closet-outfit-storage';
import type { WeekPlannedOutfit } from '@/types/style';

// ── Why this file exists ─────────────────────────────────────────────────────
//
/// CP04 (Phase 06): a planned Week day row's contextual actions used to be
// reachable only through its small ellipsis button. The row now also opens
// the same `WeekDayActionsSheet` on long-press (WP2's Looks-gallery pattern:
// `onLongPress` on the `PressableScale`, with an accessibility hint saying
// so). Unplanned rows have no actions, so they get no long-press. This file
// pins that: long-press opens the sheet on both planned variants, does
// nothing on an unplanned row, and does not break the row's tap (the closet
// variant's tap still opens the viewer).
///
/// The `PressableScale` mock wires `onLongPress` to `onContextMenu` — the
/// jsdom analogue of a stationary long-press — and the real
/// `WeekDayActionsSheet` is rendered (with the `BottomSheetModal` capture
/// mock from week-day-actions-sheet.test.tsx) so the test proves the actual
/// sheet opens with the actual actions, not a stub.

const sheetState = vi.hoisted(() => ({ props: null as { visible: boolean; onClose: () => void; onDismissed?: () => void } | null }));
const viewerOpen = vi.hoisted(() => vi.fn());

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('expo-router', () => ({
  Link: (props: { children?: unknown }) => <>{props.children}</>,
  router: { push: vi.fn() },
}));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <>{props.children}</> }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: (e: unknown) => void; onLongPress?: () => void; accessibilityLabel?: string }) => (
    <div
      role="button"
      aria-label={props.accessibilityLabel}
      onClick={(e) => props.onPress?.(e)}
      onContextMenu={(e) => {
        e.preventDefault();
        props.onLongPress?.();
      }}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/components/generated/GeneratedSketchPanel', () => ({
  GeneratedSketchPanel: () => <div data-testid="sketch-panel" />,
}));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { visible: boolean; onClose: () => void; onDismissed?: () => void; children?: unknown }) => {
    sheetState.props = props;
    return props.visible ? <div data-testid="sheet">{props.children as never}</div> : null;
  },
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#1C1C1E',
        border: '#E5E5EA',
        brandAccent: '#C83B32',
        danger: '#FF3B30',
        inverseText: '#FFFFFF',
        mutedText: '#6E6E73',
        subtleSurface: '#F7F7F7',
        subtleText: '#8E8E93',
        surface: '#FFFFFF',
        text: '#1C1C1E',
      },
    },
  }),
}));
vi.mock('@/contexts/immersive-viewer-context', () => ({ useImmersiveViewer: () => ({ open: viewerOpen }) }));
vi.mock('@/lib/look-route', () => ({ buildTierHref: () => '/tier/smart-casual' }));

const { WeekDayCard } = await import('@/components/cards/WeekDayCard');
const { ClosetWeekDayCard } = await import('@/components/cards/ClosetWeekDayCard');

afterEach(() => {
  cleanup();
  sheetState.props = null;
  viewerOpen.mockClear();
});

const day = { dayKey: '2026-12-07', dayLabel: 'Monday, December 7' };

function plannedAssignment(): WeekPlannedOutfit {
  return {
    dayKey: day.dayKey,
    requestId: 'req-1',
    input: {},
    recommendation: {
      tier: 'smart-casual',
      title: 'Smart casual with a stone bomber jacket',
      anchorItem: 'Stone bomber jacket',
      keyPieces: [],
      shoes: [],
      accessories: [],
      fitNotes: [],
      whyItWorks: 'It works.',
      stylingDirection: '',
      sketchStatus: 'ready',
      sketchImageUrl: 'https://example.com/sketch.png',
    },
  } as unknown as WeekPlannedOutfit;
}

function closetAssignment(): ClosetWeekPlanItem {
  return {
    dayKey: day.dayKey,
    dayLabel: day.dayLabel,
    formality: 'smart-casual',
    outfit: {
      id: 'closet-1',
      title: 'Closet outfit',
      sketchImageUrl: 'https://example.com/sketch.png',
      sketchStatus: 'ready',
    },
    assignedAt: '2026-12-07T00:00:00.000Z',
  } as unknown as ClosetWeekPlanItem;
}

const baseProps = {
  day,
  temperatureUnit: 'celsius' as const,
  isSaved: false,
  isSaving: false,
  onSave: () => undefined,
  onRemove: () => undefined,
};

describe('Week day rows — CP04 long-press', () => {
  it('WeekDayCard (planned): long-press opens the same actions sheet as the ellipsis', () => {
    render(<WeekDayCard {...baseProps} assignment={plannedAssignment()} onMove={() => undefined} />);

    fireEvent.contextMenu(screen.getByLabelText(/Monday, December 7,/));

    expect(sheetState.props?.visible).toBe(true);
    expect(screen.getByText('View outfit')).toBeTruthy();
    expect(screen.getByText('Change outfit')).toBeTruthy();
    expect(screen.getByText('Move to another day')).toBeTruthy();
    expect(screen.getByText('Save to Looks')).toBeTruthy();
    expect(screen.getByText('Remove from week')).toBeTruthy();
  });

  it('WeekDayCard (unplanned): long-press opens nothing — there are no actions for it', () => {
    render(<WeekDayCard {...baseProps} onMove={() => undefined} />);

    fireEvent.contextMenu(screen.getByLabelText(/unplanned/));

    expect(sheetState.props).toBeNull();
    expect(screen.queryByText('View outfit')).toBeNull();
  });

  it('ClosetWeekDayCard (planned): long-press opens its actions sheet', () => {
    render(<ClosetWeekDayCard {...baseProps} assignment={closetAssignment()} />);

    fireEvent.contextMenu(screen.getByLabelText(/Monday, December 7,/));

    expect(sheetState.props?.visible).toBe(true);
    expect(screen.getByText('View outfit')).toBeTruthy();
    expect(screen.getByText('Save to Looks')).toBeTruthy();
    expect(screen.getByText('Remove from week')).toBeTruthy();
    expect(screen.queryByText('Change outfit')).toBeNull();
    expect(screen.queryByText('Move to another day')).toBeNull();
  });

  it('ClosetWeekDayCard: tap still opens the viewer — long-press did not break it', () => {
    render(<ClosetWeekDayCard {...baseProps} assignment={closetAssignment()} />);

    fireEvent.click(screen.getByLabelText(/Monday, December 7,/));

    expect(viewerOpen).toHaveBeenCalledTimes(1);
    expect(viewerOpen.mock.calls[0]![0].looks[0].id).toBe('closet-1');
  });
});
