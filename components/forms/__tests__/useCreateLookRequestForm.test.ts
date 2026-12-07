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
