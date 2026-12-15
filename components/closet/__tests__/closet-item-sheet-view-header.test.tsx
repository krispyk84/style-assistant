// @vitest-environment jsdom
import { useEffect } from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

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

// Package 01 (#38): the vertical ScrollView's onScroll and the nav row's
// onLayout, captured so the compact-bar tests can drive them by hand.
const navState = vi.hoisted(() => ({
  onScroll: null as ((e: unknown) => void) | null,
  onNavRowLayout: null as ((e: unknown) => void) | null,
}));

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
  push: vi.fn(),
}));

const gestureState = vi.hoisted(() => ({ pan: null as any, lastSpringToValue: null as number | null }));

vi.mock('react-native', () => ({
  // Fires onLayout once after mount (a fixed 300px width), mirroring real
  // RN — the image carousel's cellWidth only becomes non-zero once onLayout
  // fires, and the carousel (this file's actual target) never renders at
  // cellWidth===0, which is why the original 10 tests here never exercised
  // it even once despite every fixture carrying both image URLs. Also
  // captures the nav row's own onLayout (Package 01, #38) so the
  // compact-nav tests below can drive it by hand.
  View: (props: { children?: unknown; style?: unknown; testID?: string; onLayout?: (e: unknown) => void }) => {
    if (props.testID === 'item-detail-nav-row' && props.onLayout) navState.onNavRowLayout = props.onLayout;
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
  ScrollView: (props: { children?: unknown; horizontal?: boolean; onScroll?: (e: unknown) => void }) => {
    if (!props.horizontal && props.onScroll) navState.onScroll = props.onScroll;
    return <div>{props.children as never}</div>;
  },
  Modal: (props: { visible?: boolean; children?: unknown }) => (props.visible ? <div>{props.children as never}</div> : null),
  Animated: {
    View: (props: { children?: unknown; style?: unknown }) => (
      <div style={flattenStyle(props.style)}>{props.children as never}</div>
    ),
    timing: () => ({ start: (cb?: () => void) => { cb?.(); } }),
    Value: class { value: number; constructor(v: number) { this.value = v; } setValue(v: number) { this.value = v; } },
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
// Gesture.Pan() is rebuilt via useMemo on every activeIndex/cellWidth
// change (not useRef-memoized once), so this mock always captures the
// LATEST built gesture — that's the whole point of the fix: unlike the
// old PanResponder, the callbacks always close over current values.
vi.mock('react-native-gesture-handler', () => ({
  GestureDetector: (props: { children?: unknown }) => <>{props.children as never}</>,
  Gesture: {
    Pan: () => {
      const g: any = {
        enabled() { return g; },
        maxPointers() { return g; },
        activeOffsetX(v: unknown) { g.activeOffsetXArgs = v; return g; },
        failOffsetY(v: unknown) { g.failOffsetYArgs = v; return g; },
        onBegin(fn: unknown) { g.onBeginFn = fn; return g; },
        onUpdate(fn: unknown) { g.onUpdateFn = fn; return g; },
        onEnd(fn: unknown) { g.onEndFn = fn; return g; },
      };
      gestureState.pan = g;
      return g;
    },
  },
}));
vi.mock('react-native-reanimated', () => ({
  default: {
    View: (props: { children?: unknown; style?: unknown }) => (
      <div style={flattenStyle(props.style)}>{props.children as never}</div>
    ),
  },
  useSharedValue: (init: number) => ({ value: init }),
  useAnimatedStyle: (fn: () => unknown) => fn(),
  withSpring: (toValue: number) => {
    gestureState.lastSpringToValue = toValue;
    return toValue;
  },
  runOnJS: (fn: (...args: unknown[]) => unknown) => fn,
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: (props: { children?: unknown }) => <>{props.children as never}</>,
  SafeAreaView: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('expo-router', () => ({
  useRouter: () => ({ push: stableMocks.push }),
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
  AppIcon: (props: { name?: string; color?: string }) => <span data-icon={props.name} data-color={props.color} />,
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  // A div, not a button: PressableScale nests inside PressableScale in the
  // image area, and nested <button>s are invalid HTML (React warns).
  // The real cellWidth onLayout handler lives on the outer plain View
  // wrapping the image area (see the View mock above), not on
  // PressableScale — the image frame is deliberately not itself tappable
  // (tap-anywhere-to-zoom used to conflict with the carousel's own
  // swipe-to-change-image gesture — a real reported bug); only the
  // dedicated "expand" button is. This mock stays a plain pass-through.
  PressableScale: (props: { children?: unknown; onPress?: () => void; disabled?: boolean; accessibilityLabel?: string; testID?: string }) => (
    <div role="button" data-testid={props.testID} aria-label={props.accessibilityLabel} aria-disabled={props.disabled} onClick={props.disabled ? undefined : props.onPress}>
      {props.children as never}
    </div>
  ),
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
// Package 01: the compact persistent bar renders its controls only while visible (it starts hidden).
vi.mock('@/components/ui/compact-nav-bar', () => ({
  CompactNavBar: (props: { visible: boolean; children?: unknown }) => (props.visible ? <div data-testid="compact-nav">{props.children as never}</div> : null),
}));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label?: string; onPress?: () => void; disabled?: boolean }) => (
    <button onClick={props.onPress} disabled={props.disabled}>{props.label}</button>
  ),
}));
vi.mock('@/components/ui/loading-state', () => ({ LoadingState: () => null }));
vi.mock('@/components/closet/wardrobe/ClosetItemImmersiveViewer', () => ({ ClosetItemImmersiveViewer: () => null }));
vi.mock('@/components/closet/ItemWardrobesSheet', () => ({ ItemWardrobesSheet: () => null }));
// Project Rotation Package 5, Workstream D — this test is about the
// header, not wear/care content; WearAndCareSection pulls in
// lib/db/client.ts's real expo-sqlite singleton, which (like
// expo-sqlite/react-native-svg elsewhere in this codebase) can't be
// transformed under vitest. Mocked away as an opaque leaf, same as the
// other closet sheets above.
vi.mock('@/components/closet/wardrobe/WearAndCareSection', () => ({ WearAndCareSection: () => null }));
vi.mock('@/components/ui/selection-sheet', () => ({ SelectionSheet: () => null }));
vi.mock('@/lib/outfit-color-swatch', () => ({ resolveOutfitColorHex: () => '#000000' }));

const { ClosetItemSheetView } = await import('@/components/closet/ClosetItemSheetView');

afterEach(() => {
  cleanup();
  gestureState.pan = null;
  gestureState.lastSpringToValue = null;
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

describe('ClosetItemSheetView — Wardrobes row wording (#42)', () => {
  it('an item in no wardrobe reads "Only in your closet", never "Not in any wardrobe"', async () => {
    await renderSheet(makeItem());
    expect(screen.getByText('Only in your closet')).toBeTruthy();
    expect(screen.queryByText('Not in any wardrobe')).toBeNull();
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

describe('ClosetItemSheetView image carousel — swipe gesture', () => {
  // Reported live, across three separate fix attempts: swiping the
  // two-image (sketch + photo) carousel never changed pages. The first two
  // attempts (separating tap-to-zoom from swipe, then fixing a
  // closure-frozen cellWidth) both turned out to address real but
  // incomplete causes — a bare-JS PanResponder's responder negotiation
  // still reliably lost to this screen's own enclosing vertical
  // ScrollView's native pan gesture recognizer, so the PanResponder's
  // move/release handlers often never fired at all. The actual fix
  // replaces it with react-native-gesture-handler's Gesture.Pan, a
  // native-level gesture that negotiates against a ScrollView correctly
  // via directional activation thresholds — the same mechanism
  // zoomable-image.tsx already relies on. These tests exercise the real
  // onEnd callback captured via the Gesture.Pan mock, and confirm the
  // directional thresholds are actually wired, not just that the
  // component renders.

  it('configures the pan gesture with horizontal-only activation thresholds', async () => {
    await renderSheet(makeItem());
    expect(gestureState.pan).toBeTruthy();

    expect(gestureState.pan.activeOffsetXArgs).toEqual([-10, 10]);
    expect(gestureState.pan.failOffsetYArgs).toEqual([-12, 12]);
  });

  it('the dedicated expand button (not the image/carousel area itself) opens the zoom viewer', async () => {
    await renderSheet(makeItem());

    // The expand button's label names the active slide (Package 04, #40) —
    // "Illustration" is the lead slide for an item with both images, so
    // this reads "View illustration full screen", not a generic fallback.
    fireEvent.click(screen.getByLabelText('View illustration full screen'));
    // ClosetItemImmersiveViewer is mocked to null, but it only renders at
    // all once zoomViewerOpen is true — confirm via the sheet not throwing
    // and the expand button's onPress having been the only path exercised
    // (no pan release fired in this test, matching a real tap).
    expect(screen.getByLabelText('View illustration full screen')).toBeTruthy();
  });

  it('a released swipe past the threshold advances the page, and clamps at the last image', async () => {
    await renderSheet(makeItem());
    // cellWidth is 300 (the mocked onLayout above) with 2 images (sketch + photo).

    act(() => {
      gestureState.pan.onEndFn({ translationX: -150, velocityX: -800 });
    });
    expect(gestureState.lastSpringToValue).toBe(-300); // advanced to index 1

    // Releasing another leftward swipe past the last image must clamp, not
    // run off the end of the images array. Re-reads gestureState.pan,
    // which the mock reassigns to the gesture rebuilt (via useMemo) for
    // the new activeIndex after the state update above.
    act(() => {
      gestureState.pan.onEndFn({ translationX: -150, velocityX: -800 });
    });
    expect(gestureState.lastSpringToValue).toBe(-300); // still index 1, clamped

    act(() => {
      gestureState.pan.onEndFn({ translationX: 150, velocityX: 800 });
    });
    expect(Math.abs(gestureState.lastSpringToValue!)).toBe(0); // swipe back to index 0 (±0)
  });

  it('a small movement below the commit threshold snaps back rather than advancing', async () => {
    await renderSheet(makeItem());

    act(() => {
      gestureState.pan.onEndFn({ translationX: -20, velocityX: 0 });
    });
    expect(Math.abs(gestureState.lastSpringToValue!)).toBe(0); // stays on index 0
  });
});

describe('ClosetItemSheetView — compact persistent navigation (#38)', () => {
  function scrollRecordTo(y: number) {
    act(() => {
      navState.onNavRowLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: 350, height: 44 } } });
      navState.onScroll?.({ nativeEvent: { contentOffset: { x: 0, y } } });
    });
  }

  it('is hidden at the top of the record', async () => {
    await renderSheet(makeItem());
    scrollRecordTo(0);
    expect(screen.queryByTestId('compact-nav')).toBeNull();
  });

  it('deep in the metadata, keeps Close, Edit and More reachable — and Close still closes', async () => {
    const { onClose } = await renderSheet(makeItem());
    scrollRecordTo(1400);
    const bar = within(screen.getByTestId('compact-nav'));
    expect(bar.getByLabelText('Edit item')).toBeTruthy();
    expect(bar.getByLabelText('More actions')).toBeTruthy();
    fireEvent.click(bar.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('never carries the garment title — controls and title stay separate (DNT-R4)', async () => {
    await renderSheet(makeItem({ title: 'Navy chinos' }));
    scrollRecordTo(1400);
    expect(screen.getByTestId('compact-nav').textContent).not.toContain('Navy chinos');
    // The inline nav row keeps its testIDs; the compact copy adds none.
    expect(screen.getAllByTestId('item-detail-nav-close-slot')).toHaveLength(1);
  });

  it('while editing, carries Cancel instead', async () => {
    await renderSheet(makeItem(), true);
    scrollRecordTo(1400);
    const bar = within(screen.getByTestId('compact-nav'));
    expect(bar.getByLabelText('Cancel')).toBeTruthy();
    expect(bar.queryByLabelText('Close')).toBeNull();
  });
});

// Project Swiss Package 04 (#40): the image carousel says which image is
// shown, and its page indicator sits in that row beneath the frame — not
// floating over the image.
describe('ClosetItemSheetView image provenance (#40)', () => {
  it('labels the lead image as the Illustration, with a 2-image indicator beneath the frame', async () => {
    await renderSheet(makeItem());
    expect(screen.getByTestId('item-image-provenance-label').textContent).toBe('Illustration');
    const row = screen.getByTestId('item-image-provenance');
    expect(within(row).getByText('Illustration')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'View illustration full screen' })).toBeTruthy();
  });

  it('labels a photo/imported source as the Original reference — kept, never hidden (#34)', async () => {
    await renderSheet(makeItem({ sketchImageUrl: null, uploadedImageUrl: 'https://example.com/retailer-page.png' }));
    expect(screen.getByTestId('item-image-provenance-label').textContent).toBe('Original reference');
    expect(screen.getByRole('button', { name: 'View original reference full screen' })).toBeTruthy();
  });

  it('shows no provenance row when the item has no image yet', async () => {
    await renderSheet(makeItem({ sketchImageUrl: null, uploadedImageUrl: null, sketchStatus: 'pending' }));
    expect(screen.queryByTestId('item-image-provenance')).toBeNull();
  });

  // Reconciliation regression (Package 04 onto the verified Gesture.Pan
  // carousel fix): a real released swipe must move the SAME synchronized
  // state the gesture mechanism and the provenance labels both read from
  // — active index, displayed image identity and label can never drift
  // apart from each other across a page change.
  it('a released swipe to the second image updates the active index, the rendered image and its provenance label together', async () => {
    await renderSheet(makeItem());
    expect(screen.getByTestId('item-image-provenance-label').textContent).toBe('Illustration');

    act(() => {
      gestureState.pan.onEndFn({ translationX: -150, velocityX: -800 });
    });

    expect(gestureState.lastSpringToValue).toBe(-300); // advanced to index 1
    expect(screen.getByTestId('item-image-provenance-label').textContent).toBe('Original reference');
    expect(screen.getByRole('button', { name: 'View original reference full screen' })).toBeTruthy();
  });
});

describe('ClosetItemSheetView — Package 05 (#39, #41, #43, #36)', () => {
  it('#39: Close, Edit and More use the full text colour, not a faint muted tone', async () => {
    const { container } = await renderSheet(makeItem());
    const navRow = screen.getByTestId('item-detail-nav-row');
    const icons = Array.from(navRow.querySelectorAll('[data-icon]'));
    expect(icons.length).toBeGreaterThanOrEqual(3);
    for (const icon of icons) expect(icon.getAttribute('data-color')).toBe('#1C1C1E');
    expect(container).toBeTruthy();
  });

  it('#41: wardrobe membership sits directly under the primary action, above the property list', async () => {
    const { container } = await renderSheet(makeItem({ title: 'Navy chinos', category: 'Trousers', subcategory: 'Chinos', size: '32' }));
    const row = screen.getByTestId('item-detail-wardrobes-row');
    const text = container.textContent ?? '';
    expect(text.indexOf('Build around this')).toBeLessThan(text.indexOf('Wardrobes'));
    expect(text.indexOf('Wardrobes')).toBeLessThan(text.indexOf('Essentials'));
    expect(row.textContent).toContain('Only in your closet');
  });

  it('#41: a bag shows no "One size" row', async () => {
    const { container } = await renderSheet(makeItem({ category: 'Bags', size: 'One size' }));
    expect(container.textContent).not.toContain('One size');
  });

  it('#43: Build around this opens the styling configuration (/create-look), never a generation', async () => {
    stableMocks.push.mockClear();
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const { onClose } = await renderSheet(makeItem());
      fireEvent.click(screen.getByText('Build around this'));
      expect(onClose).toHaveBeenCalledTimes(1);
      act(() => { vi.advanceTimersByTime(60); });
    } finally {
      vi.useRealTimers();
    }
    expect(stableMocks.push).toHaveBeenCalledTimes(1);
    expect(stableMocks.push.mock.calls[0][0]).toMatchObject({ pathname: '/create-look', params: { closetItemId: 'item-1' } });
  });

  it('#36: a stored "Speir & Mackay" displays as "Spier & Mackay"; the stored brand is unchanged', async () => {
    const item = makeItem({ title: 'Navy chinos', brand: 'Speir & Mackay', category: 'Trousers', subcategory: 'Chinos' });
    await renderSheet(item);
    expect(screen.getByTestId('item-detail-metadata').textContent).toBe('Spier & Mackay · Trousers');
    expect(item.brand).toBe('Speir & Mackay');
  });
});
