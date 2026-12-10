// @vitest-environment jsdom
import { useEffect, useRef } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// The Wardrobe Edit, Part I.2: the "Build from closet" config sheet was
// rebuilt — formality rows with a checkmark, a 1/3/5 count segmented
// selector, a collapsible "Preferences" field (renamed from "Additional
// Details"), and a dynamic "Create N looks" primary action. This file
// protects: the Build-Around-a-Piece cross-link's behavior (close cleanly,
// navigate with closetOnly=true, never also fire the normal Generate
// navigation), the Generate action's formality/count/preferences wiring,
// and the count selector actually changing what gets requested.

const pushMock = vi.fn();

// RN's Pressable/Text onPress is a non-bubbling gesture-responder callback —
// nesting a real DOM <button>/<span onClick> reintroduces DOM event bubbling
// that has no RN equivalent (a tap inside the nested "Generate" button would
// otherwise also fire the modal's outer backdrop Pressable's onPress here).
// stopPropagation on every mock keeps the simulated tree's behavior faithful
// to RN's actual (non-bubbling) touch model.
vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as any}</div>,
  Text: (props: { children?: unknown; onPress?: () => void; accessibilityRole?: string }) => (
    <span
      role={props.accessibilityRole}
      onClick={props.onPress ? (e: { stopPropagation: () => void }) => { e.stopPropagation(); props.onPress!(); } : undefined}>
      {props.children as any}
    </span>
  ),
  Pressable: (props: { children?: unknown; onPress?: () => void; accessibilityLabel?: string }) => (
    <button
      aria-label={props.accessibilityLabel}
      onClick={(e: { stopPropagation: () => void }) => { e.stopPropagation(); props.onPress?.(); }}>
      {props.children as any}
    </button>
  ),
  TextInput: (props: { value?: string; onChangeText?: (t: string) => void; placeholder?: string }) => (
    <input
      placeholder={props.placeholder}
      value={props.value}
      onChange={(e) => props.onChangeText?.(e.target.value)}
    />
  ),
  ScrollView: (props: { children?: unknown }) => <div>{props.children as any}</div>,
  Modal: (props: { children?: unknown; visible?: boolean }) => (props.visible ? <div>{props.children as any}</div> : null),
  KeyboardAvoidingView: (props: { children?: unknown }) => <div>{props.children as any}</div>,
  Platform: { OS: 'ios' },
  useWindowDimensions: () => ({ height: 800, width: 400 }),
  // Minimal, inert stand-in -- SegmentedControl (the count selector) reads
  // Animated.Value/timing/spring but this file never asserts on its motion.
  Animated: {
    Value: class { constructor(public _v: number) {} setValue() {} },
    timing: () => ({ start: (cb?: () => void) => cb?.() }),
    spring: () => ({ start: (cb?: () => void) => cb?.() }),
    parallel: (animations: { start: (cb?: () => void) => void }[]) => ({
      start: (cb?: () => void) => { animations.forEach((a) => a.start()); cb?.(); },
    }),
  },
}));

vi.mock('expo-router', () => ({ router: { push: pushMock } }));
// Presentation note (Phase 05B): the modal now presents through the
// canonical BottomSheetModal (was a hand-rolled centered Modal + raw
// Pressables). The mock below reflects that — the behaviour these tests
// pin is unchanged.
// Stateful, not trivial: fires onDismissed on a true->false transition, so
// the main-sheet/picker-sheet handoff (hide, wait for onDismissed, THEN
// mount the picker) can actually be exercised — a trivial mock that just
// renders/unmounts never calls onDismissed at all, which is exactly why
// the nested-Modal regression this file now guards against went untested.
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { visible: boolean; children?: unknown; onDismissed?: () => void }) => {
    const wasVisible = useRef(props.visible);
    useEffect(() => {
      if (wasVisible.current && !props.visible) props.onDismissed?.();
      wasVisible.current = props.visible;
    }, [props.visible, props.onDismissed]);
    return props.visible ? <div>{props.children as any}</div> : null;
  },
}));
vi.mock('@/components/closet/WardrobePickerSheet', () => ({
  // The real sheet reads wardrobes via its own useWardrobes() call, not a
  // prop — same mocked hook this file already stubs above.
  WardrobePickerSheet: (props: { value: string | null; onSelect: (id: string | null) => void; onClose: () => void }) => (
    <div>
      <button aria-label="All my closet" onClick={() => { props.onSelect(null); props.onClose(); }}>
        All my closet
      </button>
      <button aria-label="Business" onClick={() => { props.onSelect('business'); props.onClose(); }}>
        Business 12 pieces
      </button>
    </div>
  ),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; disabled?: boolean; accessibilityLabel?: string }) => (
    <button
      aria-label={props.accessibilityLabel}
      onClick={(e: { stopPropagation: () => void }) => { e.stopPropagation(); if (!props.disabled) props.onPress?.(); }}
      disabled={props.disabled}>
      {props.children as any}
    </button>
  ),
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <>{props.children}</>,
  // The preferences field's text takes the `body` role's family/size; the
  // test never asserts on it, so a fixed stand-in is enough.
  textRoleStyle: () => ({ fontFamily: 'System', fontSize: 16 }),
}));
// SegmentedControl reads the OS Reduce Motion setting; this file never
// asserts on motion, so a fixed "off" stands in for AccessibilityInfo.
vi.mock('@/hooks/use-reduce-motion', () => ({ useReduceMotionEnabled: () => false }));
// The modal's wardrobe selector reads the wardrobe list through the hook;
// the DB-backed hook cannot load in this test env (expo-sqlite pulls
// expo's async-require, which needs __DEV__), so stub it at the boundary.
// A real "Business" wardrobe is included so the defect-fix tests below can
// prove it's actually offered as an option once the picker opens.
vi.mock('@/hooks/use-wardrobes', () => ({
  useWardrobes: () => ({
    wardrobes: [{ id: 'business', name: 'Business', description: null, createdAt: '', updatedAt: '', memberCount: 12 }],
    isLoading: false,
    create: vi.fn(),
  }),
}));
vi.mock('@/lib/app-settings-storage', () => ({ saveAppSettings: vi.fn(() => Promise.resolve()) }));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({ theme: { colors: {}, fonts: { sansMedium: 'System' } } }),
}));

// D01 confirmation sheet (Package 02) — stand-in mirroring the real
// contract: Confirm dismisses first (onClose), then runs onConfirm.
vi.mock('@/components/generation/GenerationConfirmSheet', () => ({
  GenerationConfirmSheet: (props: { triggers: string[]; confirmLabel: string; onConfirm: () => void; onClose: () => void }) => (
    <div data-testid="confirm-sheet" data-triggers={props.triggers.join(',')}>
      <button data-testid="confirm-sheet-confirm" onClick={() => { props.onClose(); props.onConfirm(); }}>{props.confirmLabel}</button>
      <button data-testid="confirm-sheet-cancel" onClick={props.onClose}>Keep editing</button>
    </div>
  ),
}));

const { GenerateOutfitsModal } = await import('@/components/closet/GenerateOutfitsModal');

function fakeHook(overrides: Partial<{ isOpen: boolean; formality: string; count: 1 | 3 | 5; additionalDetails: string; collectionId: string | null }> = {}) {
  return {
    isOpen: true,
    close: vi.fn(),
    formality: 'smart-casual' as const,
    setFormality: vi.fn(),
    count: 5 as const,
    setCount: vi.fn(),
    additionalDetails: '',
    setAdditionalDetails: vi.fn(),
    collectionId: null,
    setCollectionId: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  pushMock.mockClear();
});

afterEach(() => {
  cleanup();
});

function textOf(container: HTMLElement) {
  return (container.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('GenerateOutfitsModal — Build Around a Piece cross-link', () => {
  it('renders the helper sentence in Preferences once expanded', () => {
    const hook = fakeHook();
    const { container } = render(<GenerateOutfitsModal hook={hook as any} />);
    fireEvent.click(screen.getByLabelText('Expand preferences'));
    expect(textOf(container)).toContain('e.g. include a sport coat');
  });

  it('"Start with a specific piece" renders as an interactive inline link', () => {
    const hook = fakeHook();
    render(<GenerateOutfitsModal hook={hook as any} />);
    fireEvent.click(screen.getByLabelText('Expand preferences'));
    const link = screen.getByText('Start with a specific piece');
    expect(link.getAttribute('role')).toBe('link');
  });

  it('tapping the link closes this modal cleanly (no stacked modal)', () => {
    const hook = fakeHook();
    render(<GenerateOutfitsModal hook={hook as any} />);
    fireEvent.click(screen.getByLabelText('Expand preferences'));
    fireEvent.click(screen.getByText('Start with a specific piece'));
    expect(hook.close).toHaveBeenCalledTimes(1);
  });

  it('tapping the link navigates into /create-look with closetOnly=true', () => {
    const hook = fakeHook();
    render(<GenerateOutfitsModal hook={hook as any} />);
    fireEvent.click(screen.getByLabelText('Expand preferences'));
    fireEvent.click(screen.getByText('Start with a specific piece'));

    expect(pushMock).toHaveBeenCalledTimes(1);
    const call = pushMock.mock.calls[0]![0];
    expect(call.pathname).toBe('/create-look');
    expect(call.params.closetOnly).toBe('true');
    expect(typeof call.params.fresh).toBe('string');
  });

  it('tapping the link does not also trigger the normal Generate navigation', () => {
    const hook = fakeHook();
    render(<GenerateOutfitsModal hook={hook as any} />);
    fireEvent.click(screen.getByLabelText('Expand preferences'));
    fireEvent.click(screen.getByText('Start with a specific piece'));

    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(pushMock.mock.calls[0]![0].pathname).not.toBe('/generate-outfits');
  });
});

describe('GenerateOutfitsModal — normal entry regression', () => {
  it('the Create action still closes the modal and navigates to /generate-outfits with formality/count/preferences', () => {
    const hook = fakeHook({ formality: 'business', count: 3, additionalDetails: 'black-tie gala' });
    render(<GenerateOutfitsModal hook={hook as any} />);
    fireEvent.click(screen.getByText('Create 3 looks'));

    expect(hook.close).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledTimes(1);
    const call = pushMock.mock.calls[0]![0];
    expect(call.pathname).toBe('/generate-outfits');
    expect(call.params.formality).toBe('business');
    expect(call.params.additionalDetails).toBe('black-tie gala');
    expect(call.params.count).toBe('3');
  });

  it('the modal heading reflects the new copy, with no legacy framing sentence', () => {
    const hook = fakeHook();
    const { container } = render(<GenerateOutfitsModal hook={hook as any} />);
    expect(textOf(container)).toContain('Build from closet.');
    expect(textOf(container)).not.toContain('Built entirely from your closet');
    expect(textOf(container)).not.toContain('Generate 5 Outfits');
  });

  it('the primary action label pluralizes correctly for a single look', () => {
    const hook = fakeHook({ count: 1 });
    render(<GenerateOutfitsModal hook={hook as any} />);
    expect(screen.getByText('Create 1 look')).toBeTruthy();
  });
});

describe('GenerateOutfitsModal — wardrobe picker defect fix', () => {
  // Root cause: this sheet stayed visible (`isOpen` alone) while the
  // picker/manager sheet opened as a sibling — two simultaneously-open
  // native Modals, so the tap never visibly reached the picker. These
  // tests are the first to actually exercise that nested-rendering path;
  // the suite above passed throughout even with the bug present, since
  // none of it ever clicked the WardrobeSelector row.

  it('tapping the wardrobe selector hides the main sheet and opens the picker', () => {
    const hook = fakeHook();
    render(<GenerateOutfitsModal hook={hook as any} />);
    expect(screen.getByText('Build from closet.')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Use pieces from, All my closet'));

    expect(screen.queryByText('Build from closet.')).toBeNull();
    expect(screen.getByLabelText('Business')).toBeTruthy();
    expect(screen.getByLabelText('All my closet')).toBeTruthy();
  });

  it('selecting a wardrobe returns to the main sheet with other config preserved', () => {
    const hook = fakeHook({ formality: 'business', count: 3, additionalDetails: 'client dinner' });
    render(<GenerateOutfitsModal hook={hook as any} />);

    fireEvent.click(screen.getByLabelText('Use pieces from, All my closet'));
    fireEvent.click(screen.getByLabelText('Business'));

    expect(hook.setCollectionId).toHaveBeenCalledWith('business');
    // Back on the main sheet, not stuck on/behind the picker.
    expect(screen.getByText('Build from closet.')).toBeTruthy();
    expect(screen.getByText('Create 3 looks')).toBeTruthy();
  });

  it('a fresh open always starts on the main sheet, even if a prior session left the picker open', () => {
    const hook = fakeHook();
    const { rerender } = render(<GenerateOutfitsModal hook={hook as any} />);
    fireEvent.click(screen.getByLabelText('Use pieces from, All my closet'));
    expect(screen.queryByText('Build from closet.')).toBeNull();

    // Close and reopen the whole feature.
    rerender(<GenerateOutfitsModal hook={{ ...hook, isOpen: false } as any} />);
    rerender(<GenerateOutfitsModal hook={{ ...hook, isOpen: true } as any} />);

    expect(screen.getByText('Build from closet.')).toBeTruthy();
  });
});

// ── Package 02 / D01: generation commitment boundary (#47) ──────────────────
//
// Build from closet is closet-only by construction (no T2) and never
// regenerates over a saved look (no T3); T1 fires when the count is above
// the default of 3. router.push is the request boundary (mocked).
describe('GenerateOutfitsModal — D01 commitment boundary', () => {
  it('shows the inline summary — what and how many, nothing about cost', () => {
    const { container } = render(<GenerateOutfitsModal hook={fakeHook({ count: 3 }) as any} />);
    expect(textOf(container)).toContain('3 looks, using only pieces you own.');
    expect(textOf(container)).not.toMatch(/token|cost|\$/i);
  });

  it('no trigger (3 looks): submits directly, no confirmation sheet', () => {
    render(<GenerateOutfitsModal hook={fakeHook({ count: 3 }) as any} />);
    fireEvent.click(screen.getByText('Create 3 looks'));
    expect(screen.queryByTestId('confirm-sheet')).toBeNull();
    expect(pushMock).toHaveBeenCalledTimes(1);
  });

  it('T1 (5 looks, above the default of 3): asks first and submits nothing yet', () => {
    const hook = fakeHook({ count: 5 });
    render(<GenerateOutfitsModal hook={hook as any} />);
    fireEvent.click(screen.getByText('Create 5 looks'));
    expect(screen.getByTestId('confirm-sheet').dataset.triggers).toBe('look-count-above-default');
    expect(pushMock).not.toHaveBeenCalled();
    expect(hook.close).not.toHaveBeenCalled();
  });

  it('T1: cancelling submits nothing', () => {
    const hook = fakeHook({ count: 5 });
    render(<GenerateOutfitsModal hook={hook as any} />);
    fireEvent.click(screen.getByText('Create 5 looks'));
    fireEvent.click(screen.getByTestId('confirm-sheet-cancel'));
    expect(screen.queryByTestId('confirm-sheet')).toBeNull();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('T1: confirming closes the sheet and submits exactly once', () => {
    const hook = fakeHook({ count: 5 });
    render(<GenerateOutfitsModal hook={hook as any} />);
    fireEvent.click(screen.getByText('Create 5 looks'));
    fireEvent.click(screen.getByTestId('confirm-sheet-confirm'));
    expect(hook.close).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(pushMock.mock.calls[0]![0].params.count).toBe('5');
  });

  it('double-submit: repeated taps produce exactly one request', () => {
    // close() is a mock here, so the sheet stays open between taps — the
    // worst case: only the in-flight guard stands between taps and pushes.
    render(<GenerateOutfitsModal hook={fakeHook({ count: 3 }) as any} />);
    const create = screen.getByText('Create 3 looks');
    fireEvent.click(create);
    fireEvent.click(create);
    fireEvent.click(create);
    expect(pushMock).toHaveBeenCalledTimes(1);
  });

  it('opening the sheet and changing configuration starts no request', () => {
    const hook = fakeHook({ count: 3 });
    render(<GenerateOutfitsModal hook={hook as any} />);
    fireEvent.click(screen.getByLabelText('Business'));
    fireEvent.click(screen.getByLabelText('Expand preferences'));
    expect(pushMock).not.toHaveBeenCalled();
  });
});
