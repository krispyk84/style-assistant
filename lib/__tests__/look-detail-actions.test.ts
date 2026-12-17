import { describe, expect, it } from 'vitest';

import {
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
// it. Home (ER03) and Week (ER06) each pass their own context too, but
// neither carries any actions — Home's exists only to signal the
// illustration was already seen full-bleed, Week's only to carry the
// planned day's own label.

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

  it('a home look round-trips (Project Swiss ER03 — the illustration-width signal)', () => {
    expect(parseLookDetailContext(encodeLookDetailContext({ source: 'home' }))).toEqual({ source: 'home' });
  });

  it('a week look round-trips with its day label (Project Swiss ER06 — the planned-date signal)', () => {
    const params = encodeLookDetailContext({ source: 'week', dayLabel: 'Tuesday, December 16' });
    expect(parseLookDetailContext(params)).toEqual({ source: 'week', dayLabel: 'Tuesday, December 16' });
  });

  it('malformed params resolve to no context (never an action without a target)', () => {
    expect(parseLookDetailContext({})).toBeNull();
    expect(parseLookDetailContext({ lookSource: 'favourite' })).toBeNull();
    expect(parseLookDetailContext({ lookSource: 'trip' })).toBeNull();
    expect(parseLookDetailContext({ lookSource: 'week' })).toBeNull();
  });

  it('buildTierHref without a context adds no detail-context params', () => {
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
  it('no context: no Save, no Add to week, no Remove — unchanged', () => {
    expect(resolveLookDetailActions(null)).toEqual({ showSave: false, showAddToWeek: false, showRemoveFavourite: false });
  });

  it('home context (ER03\'s illustration-width signal): no actions, same as no context', () => {
    expect(resolveLookDetailActions({ source: 'home' })).toEqual({ showSave: false, showAddToWeek: false, showRemoveFavourite: false });
  });

  it('week context (ER06\'s planned-date signal): no actions, same as no context', () => {
    expect(resolveLookDetailActions({ source: 'week', dayLabel: 'Tuesday, December 16' })).toEqual({ showSave: false, showAddToWeek: false, showRemoveFavourite: false });
  });

  it('History: Save is offered; nothing destructive or editable on the detail', () => {
    const model = resolveLookDetailActions({ source: 'history' });
    expect(model.showSave).toBe(true);
    expect(model.showAddToWeek).toBe(false);
    expect(model.showRemoveFavourite).toBe(false);
  });

  it('Favourite: no Save; Add to week and Remove from favourites are both direct actions', () => {
    const model = resolveLookDetailActions({ source: 'favourite', savedOutfitId: 'x' });
    expect(model.showSave).toBe(false);
    expect(model.showAddToWeek).toBe(true);
    expect(model.showRemoveFavourite).toBe(true);
  });

  it('labels state their consequence', () => {
    expect(SAVE_TO_FAVOURITES_LABEL).toBe('Save to favourites');
    expect(SAVED_TO_FAVOURITES_LABEL).toBe('Saved to favourites');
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
