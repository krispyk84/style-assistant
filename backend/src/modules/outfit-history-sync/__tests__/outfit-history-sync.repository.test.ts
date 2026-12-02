import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Prisma } from '@prisma/client';

// Self-hosting migration: proves outfitHistorySyncRepository reproduces the
// exact CAS/tombstone contract the direct-Supabase `saved_outfits`/
// `week_plan` RPCs used to provide (create only succeeds once; update/delete
// require an exact syncVersion match via a single atomic updateMany; delete
// is always soft). Mirrors
// ../../closet-outfit-sync/__tests__/closet-outfit-sync.repository.phase1a.test.ts's
// mocking convention — DB-free, mocks prisma directly.

const savedCreate = vi.fn();
const savedUpdateMany = vi.fn();
const savedFindFirst = vi.fn();
const savedFindMany = vi.fn();

const weekCreate = vi.fn();
const weekUpdateMany = vi.fn();
const weekFindUnique = vi.fn();
const weekFindMany = vi.fn();

vi.mock('../../../db/prisma.js', () => ({
  prisma: {
    savedOutfitSync: { create: savedCreate, updateMany: savedUpdateMany, findFirst: savedFindFirst, findMany: savedFindMany },
    weekPlanSync: { create: weekCreate, updateMany: weekUpdateMany, findUnique: weekFindUnique, findMany: weekFindMany },
  },
}));

const { outfitHistorySyncRepository } = await import('../outfit-history-sync.repository.js');

function p2002() {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' });
}

beforeEach(() => {
  savedCreate.mockReset();
  savedUpdateMany.mockReset();
  savedFindFirst.mockReset();
  savedFindMany.mockReset();
  weekCreate.mockReset();
  weekUpdateMany.mockReset();
  weekFindUnique.mockReset();
  weekFindMany.mockReset();
});

describe('outfitHistorySyncRepository — saved outfits', () => {
  it('createSavedOutfit returns created with the new row on success', async () => {
    const row = { id: 's1', supabaseUserId: 'u1', requestId: 'r1', savedAt: new Date(), input: {}, recommendation: {}, syncVersion: 1, deletedAt: null };
    savedCreate.mockResolvedValue(row);

    const result = await outfitHistorySyncRepository.createSavedOutfit({
      id: 's1', supabaseUserId: 'u1', requestId: 'r1', savedAt: '2026-01-01', input: {}, recommendation: {},
    });

    expect(result).toEqual({ status: 'created', row });
  });

  it('createSavedOutfit returns create_conflict with the existing row on a P2002 (id already exists)', async () => {
    savedCreate.mockRejectedValue(p2002());
    const existing = { id: 's1', supabaseUserId: 'u1', requestId: 'r1', savedAt: new Date(), input: {}, recommendation: {}, syncVersion: 3, deletedAt: null };
    savedFindFirst.mockResolvedValue(existing);

    const result = await outfitHistorySyncRepository.createSavedOutfit({
      id: 's1', supabaseUserId: 'u1', requestId: 'r1', savedAt: '2026-01-01', input: {}, recommendation: {},
    });

    expect(result).toEqual({ status: 'create_conflict', row: existing });
  });

  it('createSavedOutfit rethrows non-P2002 errors instead of swallowing them', async () => {
    savedCreate.mockRejectedValue(new Error('connection lost'));

    await expect(
      outfitHistorySyncRepository.createSavedOutfit({ id: 's1', supabaseUserId: 'u1', requestId: 'r1', savedAt: '2026-01-01', input: {}, recommendation: {} })
    ).rejects.toThrow('connection lost');
  });

  it('updateSavedOutfitVersioned applies when updateMany matches exactly the given baseVersion', async () => {
    savedUpdateMany.mockResolvedValue({ count: 1 });
    const updated = { id: 's1', supabaseUserId: 'u1', requestId: 'r1', savedAt: new Date(), input: {}, recommendation: {}, syncVersion: 2, deletedAt: null };
    savedFindFirst.mockResolvedValue(updated);

    const result = await outfitHistorySyncRepository.updateSavedOutfitVersioned({
      id: 's1', supabaseUserId: 'u1', baseVersion: 1, requestId: 'r1', savedAt: '2026-01-02', input: {}, recommendation: {},
    });

    expect(result).toEqual({ status: 'applied', row: updated });
    expect(savedUpdateMany).toHaveBeenCalledWith({
      where: { id: 's1', supabaseUserId: 'u1', syncVersion: 1 },
      data: { requestId: 'r1', savedAt: '2026-01-02', input: {}, recommendation: {}, syncVersion: { increment: 1 }, deletedAt: null },
    });
  });

  it('updateSavedOutfitVersioned returns conflict with the current row when baseVersion is stale but the row exists', async () => {
    savedUpdateMany.mockResolvedValue({ count: 0 });
    const current = { id: 's1', supabaseUserId: 'u1', requestId: 'r1', savedAt: new Date(), input: {}, recommendation: {}, syncVersion: 5, deletedAt: null };
    savedFindFirst.mockResolvedValue(current);

    const result = await outfitHistorySyncRepository.updateSavedOutfitVersioned({
      id: 's1', supabaseUserId: 'u1', baseVersion: 1, requestId: 'r1', savedAt: '2026-01-02', input: {}, recommendation: {},
    });

    expect(result).toEqual({ status: 'conflict', row: current });
  });

  it('updateSavedOutfitVersioned returns not_found (row: null) when no row matches this id/owner at all', async () => {
    savedUpdateMany.mockResolvedValue({ count: 0 });
    savedFindFirst.mockResolvedValue(null);

    const result = await outfitHistorySyncRepository.updateSavedOutfitVersioned({
      id: 'missing', supabaseUserId: 'u1', baseVersion: 1, requestId: 'r1', savedAt: '2026-01-02', input: {}, recommendation: {},
    });

    expect(result).toEqual({ status: 'not_found', row: null });
  });

  it('updateSavedOutfitVersioned scopes the WHERE clause by the caller\'s own supabaseUserId, not just id', async () => {
    savedUpdateMany.mockResolvedValue({ count: 0 });
    savedFindFirst.mockResolvedValue(null);

    await outfitHistorySyncRepository.updateSavedOutfitVersioned({
      id: 's1', supabaseUserId: 'attacker', baseVersion: 1, requestId: 'r1', savedAt: '2026-01-02', input: {}, recommendation: {},
    });

    expect(savedUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 's1', supabaseUserId: 'attacker' }) })
    );
  });

  it('deleteSavedOutfitVersioned soft-deletes: sets deletedAt and increments syncVersion, never a physical delete call', async () => {
    savedUpdateMany.mockResolvedValue({ count: 1 });
    const deleted = { id: 's1', supabaseUserId: 'u1', requestId: 'r1', savedAt: new Date(), input: {}, recommendation: {}, syncVersion: 2, deletedAt: new Date() };
    savedFindFirst.mockResolvedValue(deleted);

    const result = await outfitHistorySyncRepository.deleteSavedOutfitVersioned({ id: 's1', supabaseUserId: 'u1', baseVersion: 1 });

    expect(result).toEqual({ status: 'applied', row: deleted });
    expect(savedUpdateMany).toHaveBeenCalledWith({
      where: { id: 's1', supabaseUserId: 'u1', syncVersion: 1 },
      data: { deletedAt: expect.any(Date), syncVersion: { increment: 1 } },
    });
  });

  it('deleteSavedOutfitVersioned returns conflict on a stale baseVersion without deleting anything', async () => {
    savedUpdateMany.mockResolvedValue({ count: 0 });
    const current = { id: 's1', supabaseUserId: 'u1', requestId: 'r1', savedAt: new Date(), input: {}, recommendation: {}, syncVersion: 4, deletedAt: null };
    savedFindFirst.mockResolvedValue(current);

    const result = await outfitHistorySyncRepository.deleteSavedOutfitVersioned({ id: 's1', supabaseUserId: 'u1', baseVersion: 1 });

    expect(result).toEqual({ status: 'conflict', row: current });
  });

  it('findAllSavedOutfits filters deletedAt: null; findAllSavedOutfitsIncludingDeleted does not', async () => {
    savedFindMany.mockResolvedValue([]);
    await outfitHistorySyncRepository.findAllSavedOutfits('u1');
    expect(savedFindMany).toHaveBeenCalledWith({ where: { supabaseUserId: 'u1', deletedAt: null }, orderBy: { savedAt: 'desc' } });

    savedFindMany.mockResolvedValue([]);
    await outfitHistorySyncRepository.findAllSavedOutfitsIncludingDeleted('u1');
    expect(savedFindMany).toHaveBeenCalledWith({ where: { supabaseUserId: 'u1' }, orderBy: { savedAt: 'desc' } });
  });
});

describe('outfitHistorySyncRepository — week plan', () => {
  it('createWeekPlanItem returns created on success', async () => {
    const row = { id: 'x', supabaseUserId: 'u1', dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: new Date(), input: {}, recommendation: {}, syncVersion: 1, deletedAt: null };
    weekCreate.mockResolvedValue(row);

    const result = await outfitHistorySyncRepository.createWeekPlanItem({
      supabaseUserId: 'u1', dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: '2026-01-01', input: {}, recommendation: {},
    });

    expect(result).toEqual({ status: 'created', row });
  });

  it('createWeekPlanItem returns create_conflict via the compound-key lookup on a P2002 — a day with any existing row (live or tombstoned) must go through update, not create', async () => {
    weekCreate.mockRejectedValue(p2002());
    const existing = { id: 'x', supabaseUserId: 'u1', dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: new Date(), input: {}, recommendation: {}, syncVersion: 3, deletedAt: new Date() };
    weekFindUnique.mockResolvedValue(existing);

    const result = await outfitHistorySyncRepository.createWeekPlanItem({
      supabaseUserId: 'u1', dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: '2026-01-01', input: {}, recommendation: {},
    });

    expect(result).toEqual({ status: 'create_conflict', row: existing });
    expect(weekFindUnique).toHaveBeenCalledWith({ where: { supabaseUserId_dayKey: { supabaseUserId: 'u1', dayKey: 'mon' } } });
  });

  it('updateWeekPlanItemVersioned applies and clears deletedAt — the legitimate tombstone-reassignment path, not an automatic undelete', async () => {
    weekUpdateMany.mockResolvedValue({ count: 1 });
    const revived = { id: 'x', supabaseUserId: 'u1', dayKey: 'mon', dayLabel: 'Monday', requestId: 'r2', assignedAt: new Date(), input: {}, recommendation: {}, syncVersion: 4, deletedAt: null };
    weekFindUnique.mockResolvedValue(revived);

    const result = await outfitHistorySyncRepository.updateWeekPlanItemVersioned({
      supabaseUserId: 'u1', dayKey: 'mon', baseVersion: 3, dayLabel: 'Monday', requestId: 'r2', assignedAt: '2026-01-02', input: {}, recommendation: {},
    });

    expect(result).toEqual({ status: 'applied', row: revived });
    expect(weekUpdateMany).toHaveBeenCalledWith({
      where: { supabaseUserId: 'u1', dayKey: 'mon', syncVersion: 3 },
      data: { dayLabel: 'Monday', requestId: 'r2', assignedAt: '2026-01-02', input: {}, recommendation: {}, syncVersion: { increment: 1 }, deletedAt: null },
    });
  });

  it('updateWeekPlanItemVersioned returns not_found for a day that was never assigned', async () => {
    weekUpdateMany.mockResolvedValue({ count: 0 });
    weekFindUnique.mockResolvedValue(null);

    const result = await outfitHistorySyncRepository.updateWeekPlanItemVersioned({
      supabaseUserId: 'u1', dayKey: 'fri', baseVersion: 1, dayLabel: 'Friday', requestId: 'r1', assignedAt: '2026-01-02', input: {}, recommendation: {},
    });

    expect(result).toEqual({ status: 'not_found', row: null });
  });

  it('deleteWeekPlanItemVersioned soft-deletes and increments version, scoped by supabaseUserId', async () => {
    weekUpdateMany.mockResolvedValue({ count: 1 });
    const deleted = { id: 'x', supabaseUserId: 'u1', dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: new Date(), input: {}, recommendation: {}, syncVersion: 2, deletedAt: new Date() };
    weekFindUnique.mockResolvedValue(deleted);

    const result = await outfitHistorySyncRepository.deleteWeekPlanItemVersioned({ supabaseUserId: 'u1', dayKey: 'mon', baseVersion: 1 });

    expect(result).toEqual({ status: 'applied', row: deleted });
    expect(weekUpdateMany).toHaveBeenCalledWith({
      where: { supabaseUserId: 'u1', dayKey: 'mon', syncVersion: 1 },
      data: { deletedAt: expect.any(Date), syncVersion: { increment: 1 } },
    });
  });

  it('findAllWeekPlanItems filters deletedAt: null; findAllWeekPlanItemsIncludingDeleted does not', async () => {
    weekFindMany.mockResolvedValue([]);
    await outfitHistorySyncRepository.findAllWeekPlanItems('u1');
    expect(weekFindMany).toHaveBeenCalledWith({ where: { supabaseUserId: 'u1', deletedAt: null }, orderBy: { dayKey: 'asc' } });

    weekFindMany.mockResolvedValue([]);
    await outfitHistorySyncRepository.findAllWeekPlanItemsIncludingDeleted('u1');
    expect(weekFindMany).toHaveBeenCalledWith({ where: { supabaseUserId: 'u1' }, orderBy: { dayKey: 'asc' } });
  });
});

describe('outfitHistorySyncRepository — findProtectedRequestIds (outfits.repository.ts\'s history-pruning guard)', () => {
  it('returns an empty set without querying anything for an empty input', async () => {
    const result = await outfitHistorySyncRepository.findProtectedRequestIds([]);
    expect(result).toEqual(new Set());
    expect(savedFindMany).not.toHaveBeenCalled();
    expect(weekFindMany).not.toHaveBeenCalled();
  });

  it('unions request ids protected by either a saved outfit or a week-plan assignment, excluding tombstoned rows', async () => {
    savedFindMany.mockResolvedValue([{ requestId: 'r1' }, { requestId: 'r2' }]);
    weekFindMany.mockResolvedValue([{ requestId: 'r2' }, { requestId: 'r3' }]);

    const result = await outfitHistorySyncRepository.findProtectedRequestIds(['r1', 'r2', 'r3', 'r4']);

    expect(result).toEqual(new Set(['r1', 'r2', 'r3']));
    expect(savedFindMany).toHaveBeenCalledWith({ where: { requestId: { in: ['r1', 'r2', 'r3', 'r4'] }, deletedAt: null }, select: { requestId: true } });
    expect(weekFindMany).toHaveBeenCalledWith({ where: { requestId: { in: ['r1', 'r2', 'r3', 'r4'] }, deletedAt: null }, select: { requestId: true } });
  });
});
