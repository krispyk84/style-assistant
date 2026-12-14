// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// WP3 moved Help Me Pick from the Closet into Style a piece, mounted with
// `stayOnCurrentScreen`. This file protects the one invariant that move
// depends on: in that mode, "Use this piece" hands the piece to the form and
// closes — it must NOT record the anchor itself (the form's own
// `handleClosetItemSelected` records it — recording here too would
// double-count `timesAnchored`) and must NOT navigate away from the form
// the user is already on. The standalone mode keeps the old behaviour.

const pushMock = vi.fn();
const recordAnchorUsedMock = vi.fn();

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as any}</div>,
  Text: (props: { children?: unknown }) => <span>{props.children as any}</span>,
  ScrollView: (props: { children?: unknown }) => <div>{props.children as any}</div>,
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('expo-router', () => ({ useRouter: () => ({ push: pushMock }) }));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { visible: boolean; children?: unknown }) =>
    props.visible ? <div>{props.children as any}</div> : null,
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; accessibilityLabel?: string }) => (
    <button
      aria-label={props.accessibilityLabel}
      onClick={(e: { stopPropagation: () => void }) => { e.stopPropagation(); props.onPress?.(); }}>
      {props.children as any}
    </button>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; onPress?: () => void }) => (
    <button onClick={(e: { stopPropagation: () => void }) => { e.stopPropagation(); props.onPress?.(); }}>
      {props.label}
    </button>
  ),
}));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => null }));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <>{props.children}</>,
}));
vi.mock('@/constants/theme', () => ({
  spacing: { xs: 6, sm: 10, md: 16, lg: 20, xl: 28, xxl: 36 },
  radius: { sm: 6, md: 10, lg: 16, pill: 999 },
  fontFamilies: { italic: 'System-Italic' },
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({ theme: { colors: {}, fonts: { sansMedium: 'System' } } }),
}));
vi.mock('@/lib/stylists', () => ({
  STYLISTS: [
    { id: 'vittorio', name: 'Vittorio', image: null },
    { id: 'alessandra', name: 'Alessandra', image: null },
  ],
}));
vi.mock('@/services/closet', () => ({
  closetService: { recordAnchorUsed: recordAnchorUsedMock },
}));

const { HelpMePickModal } = await import('@/components/closet/HelpMePickModal');

function fakeHook() {
  return {
    isOpen: true,
    open: vi.fn(),
    close: vi.fn(),
    modalState: 'result' as const,
    error: null,
    setError: vi.fn(),
    result: {
      itemId: 'item-1',
      itemTitle: 'Stone bomber jacket',
      itemImageUrl: 'https://example.com/bomber.jpg',
      itemFitStatus: 'true-to-size',
      reason: 'A strong anchor for a smart-casual day.',
      stylistId: 'vittorio' as const,
    },
    stylistId: 'vittorio' as const,
    setStylistId: vi.fn(),
    dayType: 'casual',
    setDayType: vi.fn(),
    vibe: 'classic',
    setVibe: vi.fn(),
    risk: 'balanced',
    setRisk: vi.fn(),
    season: '',
    setSeason: vi.fn(),
    handlePick: vi.fn(),
    handlePickAgain: vi.fn(),
  };
}

beforeEach(() => {
  pushMock.mockClear();
  recordAnchorUsedMock.mockClear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('HelpMePickModal — stayOnCurrentScreen (WP3, Style a piece)', () => {
  it('"Use this piece" hands the piece to the form without recording or navigating', () => {
    const hook = fakeHook();
    const onUseItem = vi.fn();
    render(<HelpMePickModal hook={hook as any} onUseItem={onUseItem} stayOnCurrentScreen />);
    fireEvent.click(screen.getByText('Use this piece'));
    expect(onUseItem).toHaveBeenCalledTimes(1);
    expect(onUseItem).toHaveBeenCalledWith({
      closetItemId: 'item-1',
      closetItemTitle: 'Stone bomber jacket',
      closetItemImageUrl: 'https://example.com/bomber.jpg',
      closetItemFitStatus: 'true-to-size',
    });
    expect(hook.close).toHaveBeenCalledTimes(1);
    // The form's handleClosetItemSelected records the anchor — recording
    // here too would double-count timesAnchored.
    expect(recordAnchorUsedMock).not.toHaveBeenCalled();
    // Already inside Style a piece — no second navigation.
    expect(pushMock).not.toHaveBeenCalled();
  });
});

describe('HelpMePickModal — standalone mode (unchanged)', () => {
  it('"Use this piece" records the anchor and navigates to /create-look', () => {
    const hook = fakeHook();
    const onUseItem = vi.fn();
    render(<HelpMePickModal hook={hook as any} onUseItem={onUseItem} />);
    fireEvent.click(screen.getByText('Use this piece'));
    expect(onUseItem).toHaveBeenCalledTimes(1);
    expect(recordAnchorUsedMock).toHaveBeenCalledWith('item-1');
    expect(pushMock).toHaveBeenCalledTimes(1);
    const call = pushMock.mock.calls[0]![0];
    expect(call.pathname).toBe('/create-look');
    expect(call.params.closetItemId).toBe('item-1');
  });
});
