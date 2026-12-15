import { describe, expect, it } from 'vitest';
import { buildConflictCheckPlan } from '../week-plan-conflicts';
import type { WeekPlannedOutfit } from '../../../types/style';
import type { ClosetWeekPlanItem } from '../../closet-outfit-storage';

// Project Rotation Package 5, Workstream F — pure plan-building logic,
// kept separate from useWeekPlan.ts (which pulls in lib/db/client.ts)
// so it stays directly unit-testable, same discipline lib/week-days.ts
// already follows.

function aiDay(dayKey: string, closetItemIds?: string[]): WeekPlannedOutfit {
  return {
    dayKey,
    dayLabel: 'Monday',
    requestId: `req-${dayKey}`,
    assignedAt: '2026-12-01T00:00:00.000Z',
    input: {} as never,
    recommendation: { closetItemIds } as never,
  };
}

function closetDay(dayKey: string, itemIds: string[]): ClosetWeekPlanItem {
  return {
    dayKey,
    dayLabel: 'Monday',
    formality: 'smart-casual',
    assignedAt: '2026-12-01T00:00:00.000Z',
    outfit: { items: itemIds.map((id) => ({ id })) } as never,
  };
}

describe('buildConflictCheckPlan', () => {
  it('includes an AI-recommended day only when it carries real closetItemIds', () => {
    const plan = buildConflictCheckPlan([aiDay('2026-12-21', ['item-1']), aiDay('2026-12-22')], []);
    expect(plan).toEqual([{ dayKey: '2026-12-21', weekPlanItemId: 'ai:2026-12-21', closetItemIds: ['item-1'] }]);
  });

  it('includes every real item from a closet-only day, since every piece there is a real ClosetItem by construction', () => {
    const plan = buildConflictCheckPlan([], [closetDay('2026-12-23', ['item-2', 'item-3'])]);
    expect(plan).toEqual([{ dayKey: '2026-12-23', weekPlanItemId: 'closet:2026-12-23', closetItemIds: ['item-2', 'item-3'] }]);
  });

  it('combines both day types and never mutates its inputs', () => {
    const aiDays = [aiDay('2026-12-21', ['item-1'])];
    const closetDays = [closetDay('2026-12-23', ['item-2'])];
    const aiCopy = structuredClone(aiDays);
    const closetCopy = structuredClone(closetDays);

    const plan = buildConflictCheckPlan(aiDays, closetDays);

    expect(plan).toHaveLength(2);
    expect(aiDays).toEqual(aiCopy);
    expect(closetDays).toEqual(closetCopy);
  });

  it('returns an empty plan when there is nothing to check', () => {
    expect(buildConflictCheckPlan([], [])).toEqual([]);
  });
});
