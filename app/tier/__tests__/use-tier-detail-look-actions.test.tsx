// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

import type { CreateLookInput, LookRecommendation } from '@/types/look-request';

// Project Swiss Package 07 — D04 (#60). The look detail's actions, per the
// state the Looks collection says the look is in. Fixture data only — the
// storage layer is mocked, nothing real is read or written.

const mocks = vi.hoisted(() => ({
  alert: vi.fn(),
  back: vi.fn(),
  showToast: vi.fn(),
  loadSavedOutfits: vi.fn(async () => [] as { id: string }[]),
  deleteSavedOutfit: vi.fn(async () => []),
  performSaveOutfit: vi.fn(async (params: { onSaved: (id: string) => void; setSaving: (v: boolean) => void }) => {
    params.setSaving(true);
    params.onSaved('saved');
    params.setSaving(false);
  }),
  assignOutfitToWeekDay: vi.fn(async () => undefined),
}));

vi.mock('react-native', () => ({ Alert: { alert: mocks.alert } }));
vi.mock('expo-router', () => ({ router: { back: mocks.back } }));
vi.mock('@/components/ui/toast-provider', () => ({ useToast: () => ({ showToast: mocks.showToast }) }));
vi.mock('@/lib/haptics', () => ({ hapticDelete: vi.fn() }));
vi.mock('@/lib/saved-outfits-storage', () => ({
  buildSavedOutfitId: (requestId: string, tier: string) => `${requestId}:${tier}`,
  loadSavedOutfits: mocks.loadSavedOutfits,
  deleteSavedOutfit: mocks.deleteSavedOutfit,
}));
vi.mock('@/lib/week-plan-storage', () => ({ assignOutfitToWeekDay: mocks.assignOutfitToWeekDay }));
vi.mock('@/app/results/result-actions', () => ({ performSaveOutfit: mocks.performSaveOutfit }));

const { useTierDetailLookActions } = await import('@/app/tier/useTierDetailLookActions');

const input = { anchorItems: [], anchorItemDescription: '', anchorImage: null, uploadedAnchorImage: null, photoPending: false, selectedTiers: ['casual'] } as CreateLookInput;
const recommendation = { tier: 'casual', title: 'Brown corduroy layers' } as LookRecommendation;

function setup(context: Parameters<typeof useTierDetailLookActions>[0]['context']) {
  return renderHook(() =>
    useTierDetailLookActions({ context, requestId: 'req-1', tier: 'casual', input, recommendation, lookTitle: 'Brown corduroy layers' }),
  );
}

type AlertButton = { text: string; style?: string; onPress?: () => void };
function lastAlertButtons(): AlertButton[] {
  return mocks.alert.mock.calls.at(-1)![2] as AlertButton[];
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.loadSavedOutfits.mockImplementation(async () => []);
});

describe('no context (Week, Home)', () => {
  it('exposes nothing and reads no storage', () => {
    const { result } = setup(null);
    expect(result.current.showSave).toBe(false);
    expect(result.current.showAddToWeek).toBe(false);
    expect(result.current.showRemoveFavourite).toBe(false);
    expect(mocks.loadSavedOutfits).not.toHaveBeenCalled();
  });
});

describe('History look', () => {
  it('saves to favourites with generation 0 (the History card’s own id) and says where it went', async () => {
    const { result } = setup({ source: 'history' });
    await waitFor(() => expect(mocks.loadSavedOutfits).toHaveBeenCalled());
    expect(result.current.showSave).toBe(true);
    expect(result.current.isSaved).toBe(false);

    await act(async () => {
      await result.current.handleSave();
    });

    expect(mocks.performSaveOutfit).toHaveBeenCalledTimes(1);
    expect(mocks.performSaveOutfit.mock.calls[0]![0]).toMatchObject({
      requestId: 'req-1',
      tier: 'casual',
      tierGeneration: 0,
      recommendation,
      savedMessage: 'Saved to favourites.',
    });
    expect(result.current.isSaved).toBe(true);
  });

  it('reads as already saved when this look is a favourite, and does not save twice', async () => {
    mocks.loadSavedOutfits.mockImplementation(async () => [{ id: 'req-1:casual' }]);
    const { result } = setup({ source: 'history' });
    await waitFor(() => expect(result.current.isSaved).toBe(true));
    await act(async () => {
      await result.current.handleSave();
    });
    expect(mocks.performSaveOutfit).not.toHaveBeenCalled();
  });

  it('a different saved look does not mark this one saved', async () => {
    mocks.loadSavedOutfits.mockImplementation(async () => [{ id: 'req-2:casual' }, { id: 'req-1:business' }]);
    const { result } = setup({ source: 'history' });
    await waitFor(() => expect(mocks.loadSavedOutfits).toHaveBeenCalled());
    expect(result.current.isSaved).toBe(false);
  });
});

describe('Favourite look', () => {
  const context = { source: 'favourite' as const, savedOutfitId: 'req-1:casual:g2' };

  it('never offers Save; Add to week and Remove from favourites are both direct actions', () => {
    const { result } = setup(context);
    expect(result.current.showSave).toBe(false);
    expect(result.current.showAddToWeek).toBe(true);
    expect(result.current.showRemoveFavourite).toBe(true);
    expect(mocks.loadSavedOutfits).not.toHaveBeenCalled();
  });

  it('asks for confirmation first — nothing is deleted until Remove is chosen', () => {
    const { result } = setup(context);
    act(() => result.current.confirmRemoveFavourite());
    expect(mocks.alert).toHaveBeenCalledTimes(1);
    expect(mocks.alert.mock.calls[0]![0]).toBe('Remove from favourites?');
    expect(mocks.deleteSavedOutfit).not.toHaveBeenCalled();
    const buttons = lastAlertButtons();
    expect(buttons.map((b) => [b.text, b.style])).toEqual([['Cancel', 'cancel'], ['Remove', 'destructive']]);
  });

  it('Cancel leaves the favourite untouched and stays on the detail', () => {
    const { result } = setup(context);
    act(() => result.current.confirmRemoveFavourite());
    lastAlertButtons().find((b) => b.text === 'Cancel')?.onPress?.();
    expect(mocks.deleteSavedOutfit).not.toHaveBeenCalled();
    expect(mocks.back).not.toHaveBeenCalled();
  });

  it('Remove deletes exactly the tapped favourite (its own saved id) and returns to the gallery', async () => {
    const { result } = setup(context);
    act(() => result.current.confirmRemoveFavourite());
    await act(async () => {
      lastAlertButtons().find((b) => b.text === 'Remove')!.onPress!();
    });
    await waitFor(() => expect(mocks.back).toHaveBeenCalledTimes(1));
    expect(mocks.deleteSavedOutfit).toHaveBeenCalledWith('req-1:casual:g2');
    expect(mocks.showToast).toHaveBeenCalledWith('Removed from favourites.');
  });

  it('a failed removal stays on the detail and says so', async () => {
    mocks.deleteSavedOutfit.mockImplementationOnce(async () => {
      throw new Error('fixture failure');
    });
    const { result } = setup(context);
    act(() => result.current.confirmRemoveFavourite());
    await act(async () => {
      lastAlertButtons().find((b) => b.text === 'Remove')!.onPress!();
    });
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith('Could not remove this look.', 'error'));
    expect(mocks.back).not.toHaveBeenCalled();
  });

  it('Add to week opens the picker, assigns the outfit to the chosen day, and closes', async () => {
    const { result } = setup(context);
    expect(result.current.weekPickerVisible).toBe(false);

    act(() => result.current.openWeekPicker());
    expect(result.current.weekPickerVisible).toBe(true);

    await act(async () => {
      await result.current.handleAssignToWeek('2026-01-05', 'Monday');
    });

    expect(mocks.assignOutfitToWeekDay).toHaveBeenCalledWith('2026-01-05', 'Monday', input, recommendation, 'req-1');
    expect(mocks.showToast).toHaveBeenCalledWith('Added to Monday.');
    expect(result.current.weekPickerVisible).toBe(false);
  });

  it('a failed week assignment stays closed and says so', async () => {
    mocks.assignOutfitToWeekDay.mockImplementationOnce(async () => {
      throw new Error('fixture failure');
    });
    const { result } = setup(context);
    await act(async () => {
      await result.current.handleAssignToWeek('2026-01-05', 'Monday');
    });
    expect(mocks.showToast).toHaveBeenCalledWith('Could not add this outfit to your week.', 'error');
    expect(result.current.weekPickerVisible).toBe(false);
  });
});

describe('History look — no Add to week or Remove', () => {
  it('only Save is offered', () => {
    const { result } = setup({ source: 'history' });
    expect(result.current.showAddToWeek).toBe(false);
    expect(result.current.showRemoveFavourite).toBe(false);
  });
});
