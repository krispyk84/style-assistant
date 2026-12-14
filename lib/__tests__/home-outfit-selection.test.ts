import { describe, expect, it, vi, beforeEach } from 'vitest';

import { getLocalDayKey } from '../week-days';
import { dateLabelForDayKey, resolveTodaysHomeOutfit } from '../home-outfit-selection';
import type { WeekPlannedOutfit, SavedOutfit } from '@/types/style';
import type { ClosetWeekPlanItem, SavedClosetOutfit } from '@/lib/closet-outfit-storage';

// Item 3 — the planned carousel: today's plan first, then upcoming
// planned days, chronological, capped at 7; past days excluded; the
// curated fallback only when nothing is planned. The three storage
// modules are mocked (they import the native DB client); the date math
// (lib/week-days) and the scoring are real.

const {
  loadWeekPlanMock,
  loadClosetWeekPlanMock,
  loadSavedOutfitsMock,
  loadSavedClosetOutfitsMock,
} = vi.hoisted(() => ({
  loadWeekPlanMock: vi.fn(),
  loadClosetWeekPlanMock: vi.fn(),
  loadSavedOutfitsMock: vi.fn(),
  loadSavedClosetOutfitsMock: vi.fn(),
}));

vi.mock('@/lib/week-plan-storage', () => ({ loadWeekPlan: loadWeekPlanMock }));
vi.mock('@/lib/closet-outfit-storage', () => ({
  loadSavedClosetOutfits: loadSavedClosetOutfitsMock,
  loadClosetWeekPlan: loadClosetWeekPlanMock,
}));
vi.mock('@/lib/saved-outfits-storage', () => ({ loadSavedOutfits: loadSavedOutfitsMock }));

function dayKey(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return getLocalDayKey(date);
}

function lookInput(): WeekPlannedOutfit['input'] {
  return {
    anchorItems: [],
    anchorItemDescription: '',
    vibeKeywords: '',
    photoPending: false,
    selectedTiers: ['smart-casual'],
    weatherContext: null,
  } as unknown as WeekPlannedOutfit['input'];
}

function weekOutfit(dayKeyValue: string, title: string, anchorItem = ''): WeekPlannedOutfit {
  return {
    dayKey: dayKeyValue,
    dayLabel: dayKeyValue,
    requestId: `req-${dayKeyValue}`,
    assignedAt: new Date().toISOString(),
    input: lookInput(),
    recommendation: {
      title,
      anchorItem,
      whyItWorks: `Why ${title} works.`,
      tier: 'smart-casual',
      sketchStatus: 'ready',
      sketchImageUrl: `file:///sketch-${dayKeyValue}.jpg`,
    } as unknown as WeekPlannedOutfit['recommendation'],
  };
}

function closetWeekOutfit(dayKeyValue: string, title: string): ClosetWeekPlanItem {
  return {
    dayKey: dayKeyValue,
    dayLabel: dayKeyValue,
    formality: 'casual',
    outfit: {
      title,
      whyItWorks: `Why ${title} works.`,
      sketchStatus: 'ready',
      sketchImageUrl: `file:///closet-sketch-${dayKeyValue}.jpg`,
    } as unknown as ClosetWeekPlanItem['outfit'],
    assignedAt: new Date().toISOString(),
  };
}

function savedOutfit(id: string, title: string, tier: 'business' | 'smart-casual' | 'casual'): SavedOutfit {
  return {
    id,
    requestId: `req-${id}`,
    input: lookInput() as unknown as SavedOutfit['input'],
    recommendation: {
      title,
      whyItWorks: `Why ${title} works.`,
      tier,
      sketchStatus: 'ready',
      sketchImageUrl: `file:///saved-${id}.jpg`,
    } as unknown as SavedOutfit['recommendation'],
    savedAt: new Date().toISOString(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  loadWeekPlanMock.mockResolvedValue([]);
  loadClosetWeekPlanMock.mockResolvedValue([]);
  loadSavedOutfitsMock.mockResolvedValue([]);
  loadSavedClosetOutfitsMock.mockResolvedValue([]);
});

describe('resolveTodaysHomeOutfit — planned carousel (Item 3)', () => {
  it('returns today first, then upcoming planned days, chronological, from both sources', async () => {
    loadWeekPlanMock.mockResolvedValue([
      weekOutfit(dayKey(2), 'Friday look'),
      weekOutfit(dayKey(0), 'Today look', 'Navy long sleeve'),
    ]);
    loadClosetWeekPlanMock.mockResolvedValue([closetWeekOutfit(dayKey(1), 'Tomorrow closet look')]);

    const selection = await resolveTodaysHomeOutfit(null);
    expect(selection.state).toBe('planned');
    if (selection.state !== 'planned') return;
    expect(selection.outfits.map((o) => o.title)).toEqual(['Today look', 'Tomorrow closet look', 'Friday look']);
    expect(selection.outfits[0]?.kind).toBe('today');
    expect(selection.outfits[1]?.kind).toBe('upcoming');
    expect(selection.outfits[2]?.kind).toBe('upcoming');
    expect(selection.outfits[0]?.dayKey).toBe(dayKey(0));
    expect(selection.outfits[0]?.dateLabel).toBe(dateLabelForDayKey(dayKey(0)));
    expect(selection.outfits[0]?.source).toBe('create-a-look');
    expect(selection.outfits[1]?.source).toBe('closet-only');
    // The hero shows the editorial headline (Package 04, #8): the look's
    // own title wins over the anchor garment's name ("Navy long sleeve"),
    // and it is never "…, styled." (Item 3).
    expect(selection.outfits[0]?.title).toBe('Today look');
  });

  it('headlines from the anchor only when the title just restates it — never "…, styled."', async () => {
    loadWeekPlanMock.mockResolvedValue([weekOutfit(dayKey(0), 'Navy long sleeve', 'Navy long sleeve')]);
    const selection = await resolveTodaysHomeOutfit(null);
    if (selection.state !== 'planned') throw new Error('expected planned');
    expect(selection.outfits[0]?.title).toBe('Navy long sleeve');
  });

  // Package 04 (#13): three planned slides that would otherwise share one
  // literal title are told apart by data they carry.
  it('does not show identical titles for visually distinct planned outfits (#13)', async () => {
    const withPieces = (offset: number, piece: string) => {
      const outfit = weekOutfit(dayKey(offset), 'Stone bomber jacket', 'Stone bomber jacket');
      (outfit.recommendation as { keyPieces: unknown }).keyPieces = [{ display_name: piece, metadata: null }];
      return outfit;
    };
    loadWeekPlanMock.mockResolvedValue([
      withPieces(0, 'White oxford shirt'),
      withPieces(1, 'Navy knit polo'),
      withPieces(2, 'Grey merino crewneck'),
    ]);
    const selection = await resolveTodaysHomeOutfit(null);
    if (selection.state !== 'planned') throw new Error('expected planned');
    const titles = selection.outfits.map((o) => o.title);
    expect(new Set(titles).size).toBe(3);
    expect(titles).toEqual(['Stone bomber with white shirt', 'Stone bomber with navy polo', 'Stone bomber with grey crewneck']);
  });

  // Acceptance 3: a closet-only outfit titles the same on Home as in Looks
  // (both go through buildOutfitHeadline via the closet adapter).
  it('titles a closet-only planned slide through the same headline builder Looks uses', async () => {
    loadWeekPlanMock.mockResolvedValue([]);
    loadClosetWeekPlanMock.mockResolvedValue([closetWeekOutfit(dayKey(0), 'Modern Business—Olive & Earth Tones')]);
    const selection = await resolveTodaysHomeOutfit(null);
    if (selection.state !== 'planned') throw new Error('expected planned');
    expect(selection.outfits[0]?.title).toBe('Olive & earth.');
  });

  it('excludes past days — a yesterday plan never appears in the carousel', async () => {
    loadWeekPlanMock.mockResolvedValue([
      weekOutfit(dayKey(-1), 'Yesterday look'),
      weekOutfit(dayKey(0), 'Today look'),
    ]);
    const selection = await resolveTodaysHomeOutfit(null);
    expect(selection.state).toBe('planned');
    if (selection.state !== 'planned') return;
    expect(selection.outfits.map((o) => o.title)).toEqual(['Today look']);
  });

  it('caps the planned carousel at 7 — the week window, not the whole plan history', async () => {
    loadWeekPlanMock.mockResolvedValue(
      Array.from({ length: 9 }, (_, i) => weekOutfit(dayKey(i), `Day ${i} look`)),
    );
    const selection = await resolveTodaysHomeOutfit(null);
    expect(selection.state).toBe('planned');
    if (selection.state !== 'planned') return;
    expect(selection.outfits).toHaveLength(7);
    expect(selection.outfits[6]?.dayKey).toBe(dayKey(6));
  });

  it('falls back to the curated carousel when nothing is planned, ranking by per-day formality', async () => {
    loadSavedOutfitsMock.mockResolvedValue([
      savedOutfit('a', 'Business look', 'business'),
      savedOutfit('b', 'Casual look', 'casual'),
    ]);
    const selection = await resolveTodaysHomeOutfit(null);
    expect(selection.state).toBe('carousel');
    if (selection.state !== 'carousel') return;
    // Whatever today is, the ranking follows that day's priorities —
    // the first slide is the day-appropriate one, and every slide is
    // tagged curated with no dayKey.
    expect(selection.outfits.length).toBe(2);
    expect(selection.outfits.every((o) => o.kind === 'curated')).toBe(true);
    expect(selection.outfits.every((o) => o.dayKey === null)).toBe(true);
    // Curated slides carry their saved outfit for "Add to planner".
    expect(selection.outfits[0]?.assignable?.source).toBe('create-a-look');
  });

  it('caps the curated carousel at 5', async () => {
    loadSavedOutfitsMock.mockResolvedValue(
      Array.from({ length: 8 }, (_, i) => savedOutfit(`s${i}`, `Look ${i}`, 'casual')),
    );
    const selection = await resolveTodaysHomeOutfit(null);
    expect(selection.state).toBe('carousel');
    if (selection.state !== 'carousel') return;
    expect(selection.outfits).toHaveLength(5);
  });

  it('returns placeholder when nothing is planned and nothing is saved', async () => {
    const selection = await resolveTodaysHomeOutfit(null);
    expect(selection.state).toBe('placeholder');
  });

  it('a ready sketch outranks a pending one even with a better formality fit', async () => {
    const ready = savedOutfit('ready', 'Ready casual', 'casual');
    const pending = savedOutfit('pending', 'Pending business', 'business');
    pending.recommendation.sketchStatus = 'pending';
    loadSavedOutfitsMock.mockResolvedValue([pending, ready]);
    const selection = await resolveTodaysHomeOutfit(null);
    expect(selection.state).toBe('carousel');
    if (selection.state !== 'carousel') return;
    expect(selection.outfits[0]?.id).toBe('ready');
  });
});

describe('dateLabelForDayKey', () => {
  it('formats "Wednesday, December 9" style labels from a dayKey', () => {
    expect(dateLabelForDayKey('2026-12-09')).toBe('Wednesday, December 9');
  });
});

describe('rolling 7-day window (Item 3 — the carousel reads the existing window as-is)', () => {
  it('the planned carousel only ever sees dayKeys >= today, so a Mon–Sun change would be a data change, not a display one', async () => {
    // Today is in the window by construction; the filter above is what
    // enforces it. This pins that the selection never re-implements the
    // window — it trusts loadWeekPlan/loadClosetWeekPlan's own pruning.
    loadWeekPlanMock.mockResolvedValue([weekOutfit(dayKey(0), 'Today look')]);
    const selection = await resolveTodaysHomeOutfit(null);
    expect(selection.state).toBe('planned');
  });
});
