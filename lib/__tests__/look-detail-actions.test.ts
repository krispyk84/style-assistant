import { describe, expect, it } from 'vitest';

import {
  REMOVE_FROM_FAVOURITES_LABEL,
  SAVED_TO_FAVOURITES_LABEL,
  SAVE_TO_FAVOURITES_LABEL,
  buildDeleteHistoryConfirmation,
  buildRemoveFavouriteConfirmation,
  encodeLookDetailContext,
  parseLookDetailContext,
  resolveLookDetailActions,
} from '@/lib/look-detail-actions';
import { buildTierHref } from '@/lib/look-route';
import type { CreateLookInput, LookRecommendation } from '@/types/look-request';

// Project Swiss Package 07 — D04 (#60): the look detail's actions depend on
// the look's actual state, carried from the Looks collection that opened
// it. Week and Home pass no context and must see no change at all.
// Planner actions are gated on O-2 / Round 7 and never appear here.

const PLANNER_LABELS = /week|planner|wear this/i;

const input: CreateLookInput = {
  anchorItems: [],
  anchorItemDescription: 'Brown corduroy jacket',
  anchorImage: null,
  uploadedAnchorImage: null,
  photoPending: false,
  selectedTiers: ['smart-casual'],
};

const recommendation = {
  tier: 'smart-casual',
  title: 'Brown corduroy layers',
  anchorItem: 'Brown corduroy jacket',
  keyPieces: [],
  shoes: [],
  accessories: [],
  fitNotes: [],
  whyItWorks: '',
  stylingDirection: '',
  detailNotes: [],
  sketchStatus: 'ready',
  sketchImageUrl: null,
} as unknown as LookRecommendation;

function paramsOf(href: ReturnType<typeof buildTierHref>): Record<string, unknown> {
  return (href as { params: Record<string, unknown> }).params;
}

describe('look detail context — route round trip', () => {
  it('a favourite carries its own saved id end to end', () => {
    const params = encodeLookDetailContext({ source: 'favourite', savedOutfitId: 'req-9:smart-casual:g2' });
    expect(parseLookDetailContext(params)).toEqual({ source: 'favourite', savedOutfitId: 'req-9:smart-casual:g2' });
  });

  it('a history look round-trips without an id', () => {
    expect(parseLookDetailContext(encodeLookDetailContext({ source: 'history' }))).toEqual({ source: 'history' });
  });

  it('malformed params resolve to no context (never an action without a target)', () => {
    expect(parseLookDetailContext({})).toBeNull();
    expect(parseLookDetailContext({ lookSource: 'favourite' })).toBeNull();
    expect(parseLookDetailContext({ lookSource: 'trip' })).toBeNull();
  });

  it('buildTierHref without a context (Week, Home) adds no detail-context params', () => {
    const params = paramsOf(buildTierHref('smart-casual', 'req-1', input, recommendation));
    expect(params).not.toHaveProperty('lookSource');
    expect(params).not.toHaveProperty('savedOutfitId');
  });

  it('buildTierHref with a favourite context carries source and saved id, keeping every other param', () => {
    const plain = paramsOf(buildTierHref('smart-casual', 'req-1', input, recommendation));
    const withContext = paramsOf(
      buildTierHref('smart-casual', 'req-1', input, recommendation, { source: 'favourite', savedOutfitId: 'req-1:smart-casual' }),
    );
    expect(withContext).toEqual({ ...plain, lookSource: 'favourite', savedOutfitId: 'req-1:smart-casual' });
    expect(parseLookDetailContext(withContext as never)).toEqual({ source: 'favourite', savedOutfitId: 'req-1:smart-casual' });
  });
});

describe('resolveLookDetailActions — D04 per state', () => {
  it('no context (Week, Home): no Save and no overflow — unchanged', () => {
    expect(resolveLookDetailActions(null)).toEqual({ showSave: false, overflow: [] });
  });

  it('History: Save is offered; nothing destructive or editable on the detail', () => {
    const model = resolveLookDetailActions({ source: 'history' });
    expect(model.showSave).toBe(true);
    expect(model.overflow).toEqual([]);
  });

  it('Favourite: no Save; Remove from favourites is contextual and destructive', () => {
    const model = resolveLookDetailActions({ source: 'favourite', savedOutfitId: 'x' });
    expect(model.showSave).toBe(false);
    expect(model.overflow).toEqual([{ key: 'remove-favourite', label: REMOVE_FROM_FAVOURITES_LABEL, destructive: true }]);
  });

  it('labels state their consequence and no state exposes Edit or a planner action', () => {
    expect(SAVE_TO_FAVOURITES_LABEL).toBe('Save to favourites');
    expect(SAVED_TO_FAVOURITES_LABEL).toBe('Saved to favourites');
    for (const context of [null, { source: 'history' as const }, { source: 'favourite' as const, savedOutfitId: 'x' }]) {
      for (const action of resolveLookDetailActions(context).overflow) {
        expect(action.label).not.toMatch(PLANNER_LABELS);
        expect(action.label).not.toMatch(/edit/i);
      }
    }
  });

  it('the removal confirmation names the look and its consequence', () => {
    const copy = buildRemoveFavouriteConfirmation('Brown corduroy layers');
    expect(copy.title).toBe('Remove from favourites?');
    expect(copy.message).toContain('Brown corduroy layers');
    expect(copy.message).toContain('Favourites');
    expect(copy.confirmLabel).toBe('Remove');
  });

  it('the History delete confirmation names its scope: every version of the look (Follow-up B)', () => {
    const many = buildDeleteHistoryConfirmation('Olive layers', 3);
    expect(many.title).toBe('Delete from history?');
    expect(many.message).toBe('All 3 versions of this look, including “Olive layers”, will be removed from History.');
    expect([many.cancelLabel, many.confirmLabel]).toEqual(['Cancel', 'Delete']);
    expect(buildDeleteHistoryConfirmation('Olive layers', 1).message).toBe('“Olive layers” will be removed from History.');
  });
});
