// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

// ── Why this file exists — D06 verification (Project Swiss Package 05) ──────
//
// D06 (approved Dec 14, 2026): three columns is the default for NEW
// installations only; every existing user's saved density is kept. Package
// 00 observed `DEFAULT_CLOSET_DENSITY = 3` already in closet-grid-utils and
// presumed Karim's 4-column grid is his stored preference. This file pins
// the FULL path end to end through the real Closet screen coordinator
// (`app/(app)/closet.tsx`) and the real settings store
// (`lib/app-settings-storage.ts`) over an in-memory AsyncStorage:
//
// - fresh install (nothing stored) → the screen renders 3 columns;
// - a stored 4 is loaded and rendered, and mounting never writes the
//   density back (no code path resets or re-saves it on load);
// - a stored 4 the device can't currently render (narrow screen / large
//   text) renders 3 but the STORED preference stays 4;
// - switching among 2 / 3 / 4 persists, and a fresh mount reads it back;
// - an invalid persisted value falls back to 3 without being rewritten.
//
// The view is mocked to a prop-capturing stub; everything between the
// settings store and the props it receives is real.

const storage = vi.hoisted(() => ({ map: new Map<string, string>(), setItem: null as unknown as ReturnType<typeof vi.fn> }));
const dims = vi.hoisted(() => ({ width: 390, fontScale: 1 }));
const captured = vi.hoisted(() => ({ props: null as Record<string, any> | null }));

vi.mock('@react-native-async-storage/async-storage', () => {
  storage.setItem = vi.fn((key: string, value: string) => {
    storage.map.set(key, value);
    return Promise.resolve();
  });
  return {
    default: {
      getItem: vi.fn((key: string) => Promise.resolve(storage.map.get(key) ?? null)),
      setItem: storage.setItem,
      removeItem: vi.fn((key: string) => {
        storage.map.delete(key);
        return Promise.resolve();
      }),
    },
  };
});

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
  useWindowDimensions: () => ({ width: dims.width, height: 844, fontScale: dims.fontScale, scale: 3 }),
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('expo-router', () => ({ router: { push: vi.fn() } }));
vi.mock('@/components/ui/segmented-control', () => ({ SegmentedControl: () => null }));
vi.mock('@/components/ui/toast-provider', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/components/closet/ClosetItemSheetView', () => ({ ClosetItemSheetView: () => null }));
vi.mock('@/components/closet/GenerateOutfitsModal', () => ({ GenerateOutfitsModal: () => null }));
vi.mock('@/components/closet/useGenerateOutfits', () => ({ useGenerateOutfits: () => ({ open: vi.fn() }) }));
vi.mock('@/components/closet/WardrobeManagerSheet', () => ({ WardrobeManagerSheet: () => null }));
vi.mock('@/components/closet/WardrobePickerSheet', () => ({ WardrobePickerSheet: () => null }));
vi.mock('@/components/closet/ItemWardrobesSheet', () => ({ ItemWardrobesSheet: () => null }));
vi.mock('@/services/closet', () => ({ closetService: { recordAnchorUsed: vi.fn(), createPairedItem: vi.fn() } }));
vi.mock('@/lib/closet-storage', () => ({ incrementClosetItemCounter: vi.fn() }));
// Project Swiss ER07 (Round 3): closet.tsx now computes the Care
// tools-menu's needs-attention count, which needs a real db handle and
// hits lib/garment-care/care-service.ts's per-item DB lookups — both
// mocked here the same way other closet.tsx tests mock expo-sqlite-backed
// modules (e.g. components/closet/wardrobe/__tests__/WearAndCareSection.test.tsx).
vi.mock('@/lib/db/client', () => ({ db: {} }));
vi.mock('@/lib/garment-care/care-service', () => ({ countItemsNeedingAttention: vi.fn(async () => 0) }));
const wardrobesValue = vi.hoisted(() => ({
  wardrobes: [],
  isLoading: false,
  getMemberIds: async () => new Set<string>(),
  addMembers: async () => 0,
}));
vi.mock('@/hooks/use-wardrobes', () => ({ useWardrobes: () => wardrobesValue }));
const dataValue = vi.hoisted(() => ({
  items: [],
  setItems: () => undefined,
  isLoading: false,
  loadError: null,
  loadItems: async () => undefined,
}));
vi.mock('@/app/(app)/useClosetData', () => ({ useClosetData: () => dataValue }));
vi.mock('@/app/(app)/FragranceClosetSection', () => ({ FragranceClosetSection: () => null }));
vi.mock('@/app/(app)/ClosetScreenView', () => ({
  CLOSET_COLLECTION_OPTIONS: ['Clothing', 'Fragrances'],
  ClosetScreenView: (props: Record<string, any>) => {
    captured.props = props;
    return null;
  },
}));

const { default: ClosetScreen } = await import('@/app/(app)/closet');
const { loadAppSettings } = await import('@/lib/app-settings-storage');

const SETTINGS_KEY = 'style-assistant/app-settings';

async function mountScreen() {
  const utils = render(<ClosetScreen />);
  // Flush the settings load.
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return utils;
}

function densityWrites(): number[] {
  return (storage.setItem.mock.calls as unknown as [string, string][])
    .filter(([key]) => key === SETTINGS_KEY)
    .map(([, value]) => JSON.parse(value).closetDensity as number);
}

beforeEach(() => {
  storage.map.clear();
  storage.setItem.mockClear();
  dims.width = 390;
  dims.fontScale = 1;
  captured.props = null;
});

afterEach(cleanup);

describe('D06 — fresh installation defaults to 3 columns', () => {
  it('with nothing stored, the Closet renders 3 columns and writes nothing on mount', async () => {
    await mountScreen();
    expect(captured.props?.density).toBe(3);
    expect(captured.props?.effectiveDensity).toBe(3);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('settings stored without a density (an install from before density existed) also resolve to 3', async () => {
    storage.map.set(SETTINGS_KEY, JSON.stringify({ trendiness: 70 }));
    await mountScreen();
    expect(captured.props?.density).toBe(3);
  });
});

describe('D06 — an existing saved preference is respected, never overridden', () => {
  it('a stored 4 is loaded and rendered as 4 columns', async () => {
    storage.map.set(SETTINGS_KEY, JSON.stringify({ closetDensity: 4 }));
    await mountScreen();
    expect(captured.props?.density).toBe(4);
    expect(captured.props?.effectiveDensity).toBe(4);
    expect(captured.props?.isFourAllowed).toBe(true);
  });

  it('mounting and unmounting with a stored 4 never writes the density back', async () => {
    storage.map.set(SETTINGS_KEY, JSON.stringify({ closetDensity: 4 }));
    const { unmount } = await mountScreen();
    unmount();
    await mountScreen();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(JSON.parse(storage.map.get(SETTINGS_KEY)!).closetDensity).toBe(4);
  });

  it('where 4 columns is not permitted (narrow screen) it renders 3, but the stored 4 survives', async () => {
    dims.width = 360;
    storage.map.set(SETTINGS_KEY, JSON.stringify({ closetDensity: 4 }));
    await mountScreen();
    expect(captured.props?.density).toBe(4);
    expect(captured.props?.effectiveDensity).toBe(3);
    expect(captured.props?.isFourAllowed).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect((await loadAppSettings()).closetDensity).toBe(4);
  });

  it('large text clamps the render to 3 without touching the stored 4', async () => {
    dims.fontScale = 1.5;
    storage.map.set(SETTINGS_KEY, JSON.stringify({ closetDensity: 4 }));
    await mountScreen();
    expect(captured.props?.effectiveDensity).toBe(3);
    expect((await loadAppSettings()).closetDensity).toBe(4);
  });

  it('an invalid persisted value falls back to 3 and is not rewritten', async () => {
    storage.map.set(SETTINGS_KEY, JSON.stringify({ closetDensity: 7 }));
    await mountScreen();
    expect(captured.props?.density).toBe(3);
    expect(storage.setItem).not.toHaveBeenCalled();
  });
});

describe('D06 — switching among 2 / 3 / 4 works and persists', () => {
  it('each change re-renders at the new density and is saved', async () => {
    await mountScreen();

    for (const next of [2, 4, 3, 4] as const) {
      await act(async () => {
        captured.props!.onDensityChange(next);
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(captured.props?.density).toBe(next);
      expect(captured.props?.effectiveDensity).toBe(next);
    }
    expect(densityWrites()).toEqual([2, 4, 3, 4]);
    expect((await loadAppSettings()).closetDensity).toBe(4);
  });

  it('a fresh mount reads the switched preference back', async () => {
    await mountScreen();
    await act(async () => {
      captured.props!.onDensityChange(2);
      await Promise.resolve();
      await Promise.resolve();
    });
    cleanup();
    captured.props = null;

    await mountScreen();
    expect((captured.props as { density?: number } | null)?.density).toBe(2);
  });
});
