import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { CreateLookInput, LookRecommendation } from '@/types/look-request';

// Follow-up B, FIX 1 — the Results screens save to Favourites
// (performSaveOutfit → saveSavedOutfit), so they must announce Favourites,
// not "Outfit saved to history.". The shared path's opt-in `savedMessage`
// stays opt-in: a caller that passes nothing still gets the old default.
// Fixture data only — storage/analytics are mocked, nothing real is written.

const mocks = vi.hoisted(() => ({ saveSavedOutfit: vi.fn(async () => undefined) }));

vi.mock('@/lib/saved-outfits-storage', () => ({
  buildSavedOutfitId: (requestId: string, tier: string, generation = 0) => `${requestId}:${tier}:${generation}`,
  saveSavedOutfit: mocks.saveSavedOutfit,
}));
vi.mock('@/lib/week-plan-storage', () => ({ assignOutfitToWeekDay: vi.fn() }));
vi.mock('@/lib/recommendation-feedback-storage', () => ({ saveRecommendationFeedback: vi.fn() }));
vi.mock('@/lib/analytics', () => ({ trackSaveOutfit: vi.fn(), trackAddToWeek: vi.fn() }));
vi.mock('@/lib/crashlytics', () => ({ recordError: vi.fn() }));

const { performSaveOutfit, SAVED_TO_FAVOURITES_MESSAGE } = await import('@/app/results/result-actions');

const input = { anchorItems: [], anchorItemDescription: '', selectedTiers: ['casual'] } as unknown as CreateLookInput;
const recommendation = { tier: 'casual', title: 'Olive layers' } as LookRecommendation;

function save(extra: { savedMessage?: string } = {}) {
  const showToast = vi.fn();
  const promise = performSaveOutfit({
    requestId: 'req-1',
    tier: 'casual',
    tierGeneration: 0,
    input,
    recommendation,
    savedOutfitIds: [],
    setSaving: vi.fn(),
    onSaved: vi.fn(),
    showToast,
    ...extra,
  });
  return { showToast, promise };
}

afterEach(() => vi.clearAllMocks());

describe('performSaveOutfit — success toast', () => {
  it('the Results message names Favourites', () => {
    expect(SAVED_TO_FAVOURITES_MESSAGE).toBe('Saved to favourites.');
  });

  it('announces the Favourites message when the Results message is passed', async () => {
    const { showToast, promise } = save({ savedMessage: SAVED_TO_FAVOURITES_MESSAGE });
    await promise;
    expect(mocks.saveSavedOutfit).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith('Saved to favourites.');
  });

  it('leaves a caller that passes no message on the unchanged default', async () => {
    const { showToast, promise } = save();
    await promise;
    expect(showToast).toHaveBeenCalledWith('Outfit saved to history.');
  });
});

// The three Results-family screens are large components; rendering each
// just to tap Save would mostly exercise unrelated mocks. Their call sites
// are pinned at source level instead, alongside the behavioural tests above.
describe('Results call sites pass the Favourites message', () => {
  const root = path.resolve(import.meta.dirname, '..', '..', '..');
  const callSites = ['app/results/useResultsActions.ts', 'app/results/MultiLookResults.tsx', 'app/results/CompareScreen.tsx'];

  function saveCalls(file: string): string[] {
    const source = readFileSync(path.join(root, file), 'utf8');
    return source.split('performSaveOutfit({').slice(1).map((chunk) => chunk.slice(0, chunk.indexOf('});')));
  }

  for (const file of callSites) {
    it(`${file} announces Favourites on every save`, () => {
      const calls = saveCalls(file);
      expect(calls.length).toBeGreaterThan(0);
      for (const call of calls) expect(call).toContain('savedMessage: SAVED_TO_FAVOURITES_MESSAGE');
    });
  }

  it('Tier Detail keeps its own Package 07 message', () => {
    for (const call of saveCalls('app/tier/useTierDetailLookActions.ts')) {
      expect(call).toContain("savedMessage: 'Saved to favourites.'");
    }
  });
});
