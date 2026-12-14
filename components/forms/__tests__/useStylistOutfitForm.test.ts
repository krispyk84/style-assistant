// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { composeStylistBrief, useStylistOutfitForm } from '@/components/forms/useStylistOutfitForm';

describe('useStylistOutfitForm', () => {
  it('selecting a stylist sets stylistId and clears any stylist error', () => {
    const { result } = renderHook(() => useStylistOutfitForm());
    act(() => result.current.setStylistError('Choose a stylist to continue.'));
    act(() => result.current.selectStylist('alessandra'));
    expect(result.current.stylistId).toBe('alessandra');
    expect(result.current.stylistError).toBeNull();
  });

  it('updating the brief clears any brief error once non-empty', () => {
    const { result } = renderHook(() => useStylistOutfitForm());
    act(() => result.current.setBriefError('Tell your stylist what you need before generating.'));
    act(() => result.current.updateBrief('drinks with friends'));
    expect(result.current.stylistBrief).toBe('drinks with friends');
    expect(result.current.briefError).toBeNull();
  });

  it('an all-whitespace brief does not clear the brief error', () => {
    const { result } = renderHook(() => useStylistOutfitForm());
    act(() => result.current.setBriefError('Tell your stylist what you need before generating.'));
    act(() => result.current.updateBrief('   '));
    expect(result.current.briefError).toBe('Tell your stylist what you need before generating.');
  });

  it('closetOnly toggles and defaults to false', () => {
    const { result } = renderHook(() => useStylistOutfitForm());
    expect(result.current.closetOnly).toBe(false);
    act(() => result.current.toggleClosetOnly());
    expect(result.current.closetOnly).toBe(true);
    act(() => result.current.toggleClosetOnly());
    expect(result.current.closetOnly).toBe(false);
  });

  it('D03 / O-12: closet-only starts OFF (exploratory) unless the route seeds it', () => {
    expect(renderHook(() => useStylistOutfitForm()).result.current.closetOnly).toBe(false);
    expect(renderHook(() => useStylistOutfitForm({ initialClosetOnly: true })).result.current.closetOnly).toBe(true);
  });

  it('wardrobe scope follows the Style a piece rules: a wardrobe implies closet-only; off clears it', () => {
    const { result } = renderHook(() => useStylistOutfitForm());
    expect(result.current.collectionId).toBeNull();
    act(() => result.current.selectCollection('w-1'));
    expect(result.current.collectionId).toBe('w-1');
    expect(result.current.closetOnly).toBe(true);
    act(() => result.current.toggleClosetOnly());
    expect(result.current.closetOnly).toBe(false);
    expect(result.current.collectionId).toBeNull();
  });

  it('formality and occasion are optional — both start unset (the stylist decides)', () => {
    const { result } = renderHook(() => useStylistOutfitForm());
    expect(result.current.formality).toBeNull();
    expect(result.current.occasion).toBeNull();
    act(() => result.current.setFormality('business'));
    expect(result.current.formality).toBe('business');
  });

  it('tapping the selected occasion again clears it', () => {
    const { result } = renderHook(() => useStylistOutfitForm());
    act(() => result.current.toggleOccasion('Dinner'));
    expect(result.current.occasion).toBe('Dinner');
    act(() => result.current.toggleOccasion('Work'));
    expect(result.current.occasion).toBe('Work');
    act(() => result.current.toggleOccasion('Work'));
    expect(result.current.occasion).toBeNull();
  });
});

describe('composeStylistBrief', () => {
  it('leaves the brief untouched when no occasion is chosen', () => {
    expect(composeStylistBrief('  Drinks after work.  ', null)).toBe('Drinks after work.');
  });

  it('leads with the occasion, then the user\'s own words', () => {
    expect(composeStylistBrief('Keep it relaxed.', 'Dinner')).toBe('Occasion: Dinner.\nKeep it relaxed.');
  });
});
