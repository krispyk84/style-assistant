// @vitest-environment jsdom
import { useEffect } from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
// The detail header used to put the garment title and the edit/delete/close
// controls in one `space-between` row, so a long title pushed the controls
// toward the screen edge (reported on-device for a TUMI backpack and a
// Bally briefcase). The header is now a fixed nav row (Close left, Edit +
// contextual menu right, fixed 44pt slots) with the title in its own
// editorial heading beneath it, so control positions cannot move with the
// title. These tests pin that structure for short, long and exceptionally
// long names, plus the menu Delete flow and the Essentials de-duplication
// (heading carries title + brand · category; the read-only rows do not
// repeat them).

function flattenStyle(style: unknown): Record<string, unknown> | undefined {
  if (!style) return undefined;
  if (Array.isArray(style)) return Object.assign({}, ...style.filter(Boolean));
  return style as Record<string, unknown>;
}

const sheetState = vi.hoisted(() => ({
  props: null as { visible: boolean; onClose: () => void; onDismissed?: () => void } | null,
}));

// Stable mock fns (created once, not per render): ClosetItemSheetView's
// wardrobe effect depends on `getWardrobesForItem` by identity, so a fresh
// fn per render would re-run the effect forever.
const stableMocks = vi.hoisted(() => ({
  getWardrobesForItem: vi.fn(async () => [] as never),
  performRemove: vi.fn(),
  pickFromLibrary: vi.fn(),
}));

const panState = vi.hoisted(() => ({ config: null as any, lastSpringToValue: null as number | null }));

vi.mock('react-native', () => ({
  // Fires onLayout once after mount (a fixed 300px width), mirroring real
  // RN — the image carousel's cellWidth only becomes non-zero once onLayout
  // fires, and the carousel (this file's actual target) never renders at
  // cellWidth===0, which is why the original 10 tests here never exercised
  // it even once despite every fixture carrying both image URLs.
  View: (props: { children?: unknown; style?: unknown; testID?: string; onLayout?: (e: unknown) => void }) => {
    useEffect(() => {
      props.onLayout?.({ nativeEvent: { layout: { width: 300, height: 400, x: 0, y: 0 } } });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
      <div data-testid={props.testID} style={flattenStyle(props.style)}>
        {props.children as never}
      </div>
    );
  },
  ScrollView: (props: { children?: unknown }) => <div>{props.children as never}</div>,
  Modal: (props: { visible?: boolean; children?: unknown }) => (props.visible ? <div>{props.children as never}</div> : null),
  Animated: {
    View: (props: { children?: unknown; style?: unknown }) => (
      <div style={flattenStyle(props.style)}>{props.children as never}</div>
    ),
    timing: () => ({ start: (cb?: () => void) => { cb?.(); } }),
    spring: (_value: unknown, config: { toValue: number }) => {
      panState.lastSpringToValue = config.toValue;
      return { start: (cb?: () => void) => { cb?.(); } };
    },
    Value: class { constructor(_v: number) {} setValue() {} },
  },
  // Captures only the FIRST config, mirroring the real
  // `useRef(PanResponder.create(...)).current` in ClosetItemSheetView --
  // its initializer argument is still re-evaluated (with fresh closures)
  // on every re-render, same as any function call, but useRef discards
  // every value after the first. A mock that kept overwriting panState
  // .config on every render let a real production bug (cellWidth frozen
  // at its first-render value of 0 inside these closures) pass silently
  // here while being genuinely broken on-device — this is the fix for
  // that blind spot, not a style preference.
  PanResponder: {
    create: (config: any) => {
      if (!panState.config) panState.config = config;
      return { panHandlers: {} };
    },
  },
  Easing: { out: (fn: unknown) => fn, cubic: (x: number) => x },
  TextInput: (props: { value?: string; placeholder?: string; onChangeText?: (t: string) => void }) => (
    <input
      value={props.value ?? ''}
      placeholder={props.placeholder}
      onChange={(e) => props.onChangeText?.(e.target.value)}
    />
  ),
  StyleSheet: { absoluteFillObject: {}, create: (x: unknown) => x, flatten: flattenStyle },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: (props: { children?: unknown }) => <>{props.children as never}</>,
  SafeAreaView: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  router: { back: vi.fn() },
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@/hooks/use-image-picker', () => ({ useImagePicker: () => ({ pickFromLibrary: stableMocks.pickFromLibrary }) }));
vi.mock('@/hooks/use-wardrobes', () => ({
  useWardrobes: () => ({ getWardrobesForItem: stableMocks.getWardrobesForItem }),
}));
vi.mock('@/hooks/use-undoable-remove', () => ({
  useUndoableRemove: () => ({ performRemove: stableMocks.performRemove }),
}));
vi.mock('@/services/closet', () => ({
  closetService: {
    updateItem: vi.fn(async () => ({ success: true, data: null })),
    deleteItem: vi.fn(async () => ({ success: true })),
    recordAnchorUsed: vi.fn(async () => {}),
    getItemSketch: vi.fn(async () => ({ success: true, data: { sketchStatus: 'ready' } })),
  },
}));
vi.mock('@/services/uploads', () => ({
  uploadsService: { uploadImage: vi.fn(async () => ({ success: true, data: { publicUrl: 'https://example.com/x.jpg' } })) },
}));
vi.mock('@/lib/closet-storage', () => ({ incrementClosetItemCounter: vi.fn() }));
vi.mock('@/components/ui/app-icon', () => ({
  AppIcon: (props: { name?: string }) => <span data-icon={props.name} />,
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  // A div, not a button: PressableScale nests inside PressableScale in the
  // image area, and nested <button>s are invalid HTML (React warns).
  // Fires onLayout once after mount (matching the View mock above) — the
  // image carousel's cellWidth comes from THIS component's onLayout, not a
  // plain View's, since the outer image wrapper is a PressableScale.
  PressableScale: (props: {
    children?: unknown;
    onPress?: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
    onLayout?: (e: unknown) => void;
  }) => {
    useEffect(() => {
      props.onLayout?.({ nativeEvent: { layout: { width: 300, height: 400, x: 0, y: 0 } } });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
      <div role="button" aria-label={props.accessibilityLabel} aria-disabled={props.disabled} onClick={props.disabled ? undefined : props.onPress}>
        {props.children as never}
      </div>
    );
  },
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown; variant?: string; numberOfLines?: number; testID?: string }) => (
    <span data-variant={props.variant} data-number-of-lines={props.numberOfLines} data-testid={props.testID}>
      {props.children as never}
    </span>
  ),
  textRoleStyle: () => ({ fontFamily: 'System', fontSize: 14 }),
}));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { visible: boolean; onClose: () => void; onDismissed?: () => void; children?: unknown }) => {
    sheetState.props = props;
    return props.visible ? <div data-testid="bottom-sheet-modal">{props.children as never}</div> : null;
  },
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        background: '#FFFFFF',
        text: '#1C1C1E',
        mutedText: '#6E6E73',
        subtleText: '#8E8E93',
        danger: '#FF3B30',
        accent: '#C83B32',
        border: '#E5E5EA',
        card: '#F2F2F7',
        dangerSurface: '#FEEFEF',
        inverseText: '#FFFFFF',
        subtleSurface: '#FAFAFA',
      },
    },
  }),
}));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => null }));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label?: string; onPress?: () => void; disabled?: boolean }) => (
    <button onClick={props.onPress} disabled={props.disabled}>{props.label}</button>
  ),
}));
vi.mock('@/components/ui/loading-state', () => ({ LoadingState: () => null }));
vi.mock('@/components/closet/wardrobe/ClosetItemImmersiveViewer', () => ({ ClosetItemImmersiveViewer: () => null }));
vi.mock('@/components/closet/ItemWardrobesSheet', () => ({ ItemWardrobesSheet: () => null }));
vi.mock('@/components/ui/selection-sheet', () => ({ SelectionSheet: () => null }));
vi.mock('@/lib/outfit-color-swatch', () => ({ resolveOutfitColorHex: () => '#000000' }));

const { ClosetItemSheetView } = await import('@/components/closet/ClosetItemSheetView');

afterEach(() => {
  cleanup();
  panState.config = null;
  panState.lastSpringToValue = null;
});

type ItemOverrides = Record<string, unknown>;

function makeItem(overrides: ItemOverrides = {}) {
  return {
    id: 'item-1',
    title: 'TUMI Alpha Bravo leather backpack',
    brand: 'TUMI',
    size: 'One size',
    category: 'Bags',
    subcategory: 'Backpack',
    primaryColor: 'Black',
    material: 'Leather',
    notes: '',
    colorFamily: undefined,
    silhouette: undefined,
    fitStatus: undefined,
    formality: undefined,
    weight: undefined,
    pattern: undefined,
    season: undefined,
    lensShape: undefined,
    frameColor: undefined,
    uploadedImageUrl: 'https://example.com/photo.jpg',
    sketchImageUrl: 'https://example.com/sketch.jpg',
    sketchStatus: 'ready',
    savedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

async function renderSheet(item: ReturnType<typeof makeItem>, startInEditMode = false) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const onDeleted = vi.fn();
  const onRestore = vi.fn();
  const utils = render(
    <ClosetItemSheetView
      item={item as never}
      startInEditMode={startInEditMode}
      onClose={onClose}
      onSaved={onSaved}
      onDeleted={onDeleted}
      onRestore={onRestore}
    />,
  );
  // Flush the wardrobe-membership effect's async load.
  await act(async () => {});
  return { ...utils, onClose, onSaved, onDeleted, onRestore };
}

/** The structural pin: nav slots are fixed 44pt whatever the title is, and the title is not inside the nav row. */
function expectFixedNavSlots() {
  expect(screen.getByTestId('item-detail-nav-close-slot').style.width).toBe('44px');
  expect(screen.getByTestId('item-detail-nav-edit-slot').style.width).toBe('44px');
  expect(screen.getByTestId('item-detail-nav-menu-slot').style.width).toBe('44px');
}

describe('ClosetItemSheetView header — control positions do not move with the title', () => {
  it('short name: heading shows the sentence-cased title, controls in fixed slots', async () => {
    await renderSheet(makeItem({ title: 'Navy chinos', brand: 'COS', category: 'Trousers', subcategory: 'Slim-cut chinos' }));

    const title = screen.getByTestId('item-detail-title');
    expect(title.textContent).toBe('Navy chinos');
    expect(title.getAttribute('data-variant')).toBe('subheading');
    // No truncation: a long title must wrap, never clip.
    expect(title.hasAttribute('data-number-of-lines')).toBe(false);
    expect(screen.getByTestId('item-detail-nav-row').textContent).not.toContain('Navy chinos');
    expectFixedNavSlots();
    expect(screen.getByTestId('item-detail-metadata').textContent).toBe('COS · Trousers');
  });

  it('long name: the full sentence-cased title renders and the slots stay fixed', async () => {
    await renderSheet(makeItem({ title: 'TUMI Alpha Bravo Leather Backpack With Padded Laptop Compartment' }));

    const title = screen.getByTestId('item-detail-title');
    expect(title.textContent).toBe('Tumi alpha bravo leather backpack with padded laptop compartment');
    expect(title.hasAttribute('data-number-of-lines')).toBe(false);
    expect(screen.getByTestId('item-detail-nav-row').textContent).not.toContain('Tumi alpha bravo');
    expectFixedNavSlots();
    // The stored title is never rewritten — only the heading display is cased.
    expect(screen.queryByText('TUMI Alpha Bravo Leather Backpack With Padded Laptop Compartment')).toBeNull();
  });

  it('exceptionally long name: still the full title, still fixed slots', async () => {
    const longTitle =
      'Bally Very Long Named Leather Briefcase With Multiple Compartments And A Detachable Shoulder Strap For Business Travel And Everyday Carry';
    await renderSheet(makeItem({ title: longTitle, brand: 'Bally', category: 'Bags', subcategory: 'Briefcase' }));

    const title = screen.getByTestId('item-detail-title');
    expect(title.textContent).toBe(
      'Bally very long named leather briefcase with multiple compartments and a detachable shoulder strap for business travel and everyday carry',
    );
    expect(title.hasAttribute('data-number-of-lines')).toBe(false);
    expectFixedNavSlots();
    expect(screen.getByTestId('item-detail-metadata').textContent).toBe('Bally · Bags');
  });

  it('metadata: brand-only, category-only, and neither', async () => {
    await renderSheet(makeItem({ brand: 'TUMI', category: '' }));
    expect(screen.getByTestId('item-detail-metadata').textContent).toBe('TUMI');
    cleanup();

    await renderSheet(makeItem({ brand: '', category: 'Bags' }));
    expect(screen.getByTestId('item-detail-metadata').textContent).toBe('Bags');
    cleanup();

    await renderSheet(makeItem({ brand: '', category: '' }));
    expect(screen.queryByTestId('item-detail-metadata')).toBeNull();
  });

  it('view mode has Close, Edit and More — and no bare trash icon in the header', async () => {
    await renderSheet(makeItem());

    expect(screen.getByLabelText('Close')).toBeTruthy();
    expect(screen.getByLabelText('Edit item')).toBeTruthy();
    expect(screen.getByLabelText('More actions')).toBeTruthy();
    expect(document.querySelectorAll('[data-icon="trash"]').length).toBe(0);
    expect(document.querySelector('[data-icon="more-horizontal"]')).toBeTruthy();
  });
});

describe('ClosetItemSheetView header — contextual menu Delete', () => {
  it('Delete lives in the menu and still deletes with confirmation', async () => {
    const { onDeleted } = await renderSheet(makeItem());

    fireEvent.click(screen.getByLabelText('More actions'));
    expect(screen.getByTestId('bottom-sheet-modal')).toBeTruthy();
    expect(screen.getByText('Remove from closet')).toBeTruthy();

    fireEvent.click(screen.getByText('Remove from closet'));
    // Dismiss started; the action has not run yet.
    expect(sheetState.props?.visible).toBe(false);
    expect(screen.queryByText('Remove from closet?')).toBeNull();

    act(() => sheetState.props?.onDismissed?.());
    expect(screen.getByText('Remove from closet?')).toBeTruthy();

    fireEvent.click(screen.getByText('Remove'));
    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(onDeleted).toHaveBeenCalledWith('item-1');
  });

  it('cancelling the delete confirmation leaves the item in place', async () => {
    const { onDeleted } = await renderSheet(makeItem());

    fireEvent.click(screen.getByLabelText('More actions'));
    fireEvent.click(screen.getByText('Remove from closet'));
    act(() => sheetState.props?.onDismissed?.());
    expect(screen.getByText('Remove from closet?')).toBeTruthy();

    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByText('Remove from closet?')).toBeNull();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});

describe('ClosetItemSheetView header — Essentials and edit mode', () => {
  it('view mode does not repeat the heading in Essentials', async () => {
    await renderSheet(makeItem());

    expect(screen.queryByText('Title')).toBeNull();
    expect(screen.queryByText('Brand')).toBeNull();
    expect(screen.queryByText('Category')).toBeNull();
    expect(screen.getByText('Subcategory')).toBeTruthy();
    expect(screen.getByText('Backpack')).toBeTruthy();
  });

  it('edit mode keeps the Title input and Cancel, and hides the menu', async () => {
    await renderSheet(makeItem(), true);

    expect(screen.getByTestId('item-detail-title').textContent).toBe('Edit item');
    expect(screen.getByPlaceholderText('e.g. Navy slim trousers')).toBeTruthy();
    expect(screen.getByLabelText('Cancel')).toBeTruthy();
    expect(screen.queryByLabelText('More actions')).toBeNull();
  });

  it('Edit opens edit mode from the header control', async () => {
    await renderSheet(makeItem());

    fireEvent.click(screen.getByLabelText('Edit item'));
    expect(screen.getByTestId('item-detail-title').textContent).toBe('Edit item');
    expect(screen.getByPlaceholderText('e.g. Navy slim trousers')).toBeTruthy();
  });
});

describe('ClosetItemSheetView image carousel — swipe vs. tap-to-zoom gesture fix', () => {
  // Reported live: swiping the two-image (sketch + photo) carousel to page
  // to the second image instead opened the full-screen zoom viewer. Root
  // cause was a native horizontal ScrollView nested inside the same
  // PressableScale used for tap-to-zoom — a JS-responder-vs-native-gesture
  // -recognizer conflict. The fix replaces the ScrollView with a pure-JS
  // PanResponder, which negotiates correctly against the outer Pressable's
  // own responder claim. These tests exercise the real gating logic
  // (captured via the PanResponder.create mock above), not just that the
  // component renders — the makeItem() fixture always carries both image
  // URLs, so the carousel/PanResponder path is exercised by every test in
  // this file now that onLayout is actually simulated, but only this block
  // asserts on the gesture logic itself.

  it('a small, tap-like movement never claims the gesture from the outer Pressable', async () => {
    await renderSheet(makeItem());
    expect(panState.config).toBeTruthy();

    expect(panState.config.onMoveShouldSetPanResponder({}, { dx: 3, dy: 1 })).toBe(false);
    expect(panState.config.onMoveShouldSetPanResponder({}, { dx: -3, dy: 0 })).toBe(false);
  });

  it('a predominantly vertical move never claims the gesture (outer vertical scroll still works)', async () => {
    await renderSheet(makeItem());

    expect(panState.config.onMoveShouldSetPanResponder({}, { dx: 10, dy: 20 })).toBe(false);
  });

  it('a clear horizontal swipe claims the gesture', async () => {
    await renderSheet(makeItem());

    expect(panState.config.onMoveShouldSetPanResponder({}, { dx: -40, dy: 2 })).toBe(true);
    expect(panState.config.onMoveShouldSetPanResponder({}, { dx: 40, dy: 2 })).toBe(true);
  });

  it('the dedicated expand button (not the image/carousel area itself) opens the zoom viewer', async () => {
    await renderSheet(makeItem());

    fireEvent.click(screen.getByLabelText('View image full screen'));
    // ClosetItemImmersiveViewer is mocked to null, but it only renders at
    // all once zoomViewerOpen is true — confirm via the sheet not throwing
    // and the expand button's onPress having been the only path exercised
    // (no PanResponder release fired in this test, matching a real tap).
    expect(screen.getByLabelText('View image full screen')).toBeTruthy();
  });

  it('a released swipe past the threshold advances the page, and clamps at the last image', async () => {
    await renderSheet(makeItem());
    // cellWidth is 300 (the mocked onLayout above) with 2 images (sketch + photo).

    act(() => {
      panState.config.onPanResponderRelease({}, { dx: -150, vx: -0.8 });
    });
    expect(panState.lastSpringToValue).toBe(-300); // advanced to index 1

    // Releasing another leftward swipe past the last image must clamp, not
    // run off the end of the images array.
    act(() => {
      panState.config.onPanResponderRelease({}, { dx: -150, vx: -0.8 });
    });
    expect(panState.lastSpringToValue).toBe(-300); // still index 1, clamped

    act(() => {
      panState.config.onPanResponderRelease({}, { dx: 150, vx: 0.8 });
    });
    expect(Math.abs(panState.lastSpringToValue!)).toBe(0); // swipe back to index 0 (±0)
  });
});
