// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const storageMock = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(storageMock.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => { storageMock.set(key, value); return Promise.resolve(); }),
    removeItem: vi.fn((key: string) => { storageMock.delete(key); return Promise.resolve(); }),
  },
}));

import { useCreateLookRequestForm } from '../useCreateLookRequestForm';
import type { CreateLookInput } from '@/types/look-request';

const BASE_INPUT: CreateLookInput = {
  anchorItems: [],
  anchorItemDescription: '',
  anchorImage: null,
  uploadedAnchorImage: null,
  photoPending: false,
  selectedTiers: ['smart-casual'],
};

beforeEach(() => {
  storageMock.clear();
});

describe('useCreateLookRequestForm — totalLookCount', () => {
  it('equals lookCount for a single selected tier', () => {
    const { result } = renderHook(() => useCreateLookRequestForm(BASE_INPUT));
    act(() => result.current.setLookCount(3));
    expect(result.current.totalLookCount).toBe(3);
  });

  it('equals the number of selected tiers once more than one is chosen, ignoring lookCount', () => {
    const { result } = renderHook(() => useCreateLookRequestForm(BASE_INPUT));
    act(() => result.current.setLookCount(3));
    act(() => result.current.toggleTier('business'));
    expect(result.current.selectedTiers).toEqual(['smart-casual', 'business']);
    expect(result.current.totalLookCount).toBe(2);
    // lookCount itself is forced back to 1 — it's meaningless once >1 tier is selected.
    expect(result.current.lookCount).toBe(1);
  });

  it('drops back to the single remaining tier’s lookCount once the brief is narrowed to one tier again', () => {
    const { result } = renderHook(() => useCreateLookRequestForm(BASE_INPUT));
    act(() => result.current.toggleTier('business'));
    act(() => result.current.toggleTier('smart-casual'));
    expect(result.current.selectedTiers).toEqual(['business']);
    expect(result.current.totalLookCount).toBe(1);
  });
});

describe('useCreateLookRequestForm — remembered defaults', () => {
  it('does not touch storage when rememberDefaults is false (a swap/anchor flow)', async () => {
    renderHook(() => useCreateLookRequestForm(BASE_INPUT, { rememberDefaults: false }));
    await Promise.resolve();
    expect(storageMock.size).toBe(0);
  });

  it('hydrates the remembered formality + closet-only choice on mount', async () => {
    storageMock.set(
      'style-assistant/app-settings',
      JSON.stringify({ lastStylingFormality: ['casual'], lastStylingClosetOnly: true }),
    );
    const { result } = renderHook(() => useCreateLookRequestForm(BASE_INPUT, { rememberDefaults: true }));
    await waitFor(() => expect(result.current.selectedTiers).toEqual(['casual']));
    expect(result.current.closetOnly).toBe(true);
  });

  it('persists a later change back to storage', async () => {
    const { result } = renderHook(() => useCreateLookRequestForm(BASE_INPUT, { rememberDefaults: true }));
    await waitFor(() => expect(result.current.selectedTiers).toEqual(['smart-casual']));
    act(() => result.current.toggleClosetOnly());
    await waitFor(() => {
      const raw = storageMock.get('style-assistant/app-settings');
      expect(raw && JSON.parse(raw).lastStylingClosetOnly).toBe(true);
    });
  });
});

describe('useCreateLookRequestForm — wardrobe scope (C04)', () => {
  it('starts at All my closet (null collectionId)', () => {
    const { result } = renderHook(() => useCreateLookRequestForm(BASE_INPUT));
    expect(result.current.collectionId).toBeNull();
    expect(result.current.closetOnly).toBe(false);
  });

  it('hydrates collectionId from the initial input (e.g. a swap/build-around entry)', () => {
    const { result } = renderHook(() =>
      useCreateLookRequestForm({ ...BASE_INPUT, closetOnly: true, collectionId: 'w-1' }),
    );
    expect(result.current.collectionId).toBe('w-1');
    expect(result.current.closetOnly).toBe(true);
  });

  it('selecting a wardrobe forces closet-only on', () => {
    const { result } = renderHook(() => useCreateLookRequestForm(BASE_INPUT));
    act(() => result.current.selectCollection('w-1'));
    expect(result.current.collectionId).toBe('w-1');
    expect(result.current.closetOnly).toBe(true);
  });

  it('selecting All my closet keeps closet-only on', () => {
    const { result } = renderHook(() => useCreateLookRequestForm(BASE_INPUT));
    act(() => result.current.selectCollection('w-1'));
    act(() => result.current.selectCollection(null));
    expect(result.current.collectionId).toBeNull();
    expect(result.current.closetOnly).toBe(true);
  });

  it('turning closet-only off clears the wardrobe choice', () => {
    const { result } = renderHook(() => useCreateLookRequestForm(BASE_INPUT));
    act(() => result.current.selectCollection('w-1'));
    act(() => result.current.toggleClosetOnly());
    expect(result.current.closetOnly).toBe(false);
    expect(result.current.collectionId).toBeNull();
  });

  it('does not remember the wardrobe choice in app settings', async () => {
    const { result } = renderHook(() => useCreateLookRequestForm(BASE_INPUT, { rememberDefaults: true }));
    await waitFor(() => expect(result.current.selectedTiers).toEqual(['smart-casual']));
    act(() => result.current.selectCollection('w-1'));
    // Wait for the save the closet-only change triggers, then assert the
    // wardrobe choice itself was never persisted — a fresh brief always
    // starts at All my closet.
    await waitFor(() => {
      const raw = storageMock.get('style-assistant/app-settings');
      expect(raw && JSON.parse(raw).lastStylingClosetOnly).toBe(true);
    });
    const saved = JSON.parse(storageMock.get('style-assistant/app-settings')!);
    expect('collectionId' in saved).toBe(false);
  });
});
