import { Prisma } from '@prisma/client';

import { prisma } from '../../db/prisma.js';

// Replaces direct-Supabase access to the `saved_outfits`/`week_plan` tables
// (self-hosting migration) — see schema.prisma's SavedOutfitSync/
// WeekPlanSync doc comments. Mirrors
// ../closet-outfit-sync/closet-outfit-sync.repository.ts's CAS semantics
// exactly: create only succeeds if no row exists yet; update/delete require
// an exact syncVersion match via a single atomic updateMany (never
// select-then-compare-then-update); delete is always soft (deletedAt set,
// row retained); a version-matched update always clears deletedAt. Every
// method returns { status, row }, matching the Postgres RPCs' status enum
// this replaces: 'created' | 'create_conflict' | 'applied' | 'conflict' |
// 'not_found' (supabase/migrations/20260907010000_phase1a_version_aware_rpcs.sql).

type SyncStatus = 'created' | 'create_conflict' | 'applied' | 'conflict' | 'not_found';

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export const outfitHistorySyncRepository = {
  // ── Saved outfits ──────────────────────────────────────────────────────

  async findAllSavedOutfits(supabaseUserId: string) {
    return prisma.savedOutfitSync.findMany({
      where: { supabaseUserId, deletedAt: null },
      orderBy: { savedAt: 'desc' },
    });
  },

  async findAllSavedOutfitsIncludingDeleted(supabaseUserId: string) {
    return prisma.savedOutfitSync.findMany({
      where: { supabaseUserId },
      orderBy: { savedAt: 'desc' },
    });
  },

  // Ownership-scoped update first; only falls through to create if no row
  // this caller owns was updated — see closet-outfit-sync.repository.ts's
  // upsertFavourite comment for why (id is fully client-supplied, so a bare
  // upsert-by-id alone would let a client overwrite another user's row by
  // reusing its id). Legacy, fire-and-forget: its route never reads a
  // return value, and a cross-user id collision is caught and swallowed.
  async upsertSavedOutfit(params: { id: string; supabaseUserId: string; requestId: string; savedAt: string; input: unknown; recommendation: unknown }) {
    const updated = await prisma.savedOutfitSync.updateMany({
      where: { id: params.id, supabaseUserId: params.supabaseUserId },
      data: {
        requestId: params.requestId,
        savedAt: params.savedAt,
        input: params.input as never,
        recommendation: params.recommendation as never,
        syncVersion: { increment: 1 },
        deletedAt: null,
      },
    });
    if (updated.count > 0) return;

    try {
      await prisma.savedOutfitSync.create({
        data: {
          id: params.id,
          supabaseUserId: params.supabaseUserId,
          requestId: params.requestId,
          savedAt: params.savedAt,
          input: params.input as never,
          recommendation: params.recommendation as never,
        },
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
    }
  },

  // Soft-delete, ownership-scoped. The `deletedAt: null` WHERE guard makes a
  // repeated legacy delete idempotent (a second call matches zero rows, no
  // version churn for a no-op repeat).
  async deleteSavedOutfit(id: string, supabaseUserId: string) {
    await prisma.savedOutfitSync.updateMany({
      where: { id, supabaseUserId, deletedAt: null },
      data: { deletedAt: new Date(), syncVersion: { increment: 1 } },
    });
  },

  async createSavedOutfit(params: { id: string; supabaseUserId: string; requestId: string; savedAt: string; input: unknown; recommendation: unknown }) {
    try {
      const row = await prisma.savedOutfitSync.create({
        data: { ...params, input: params.input as never, recommendation: params.recommendation as never },
      });
      return { status: 'created' as SyncStatus, row };
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      const existing = await prisma.savedOutfitSync.findFirst({
        where: { id: params.id, supabaseUserId: params.supabaseUserId },
      });
      return { status: 'create_conflict' as SyncStatus, row: existing };
    }
  },

  async updateSavedOutfitVersioned(params: {
    id: string;
    supabaseUserId: string;
    baseVersion: number;
    requestId: string;
    savedAt: string;
    input: unknown;
    recommendation: unknown;
  }) {
    const result = await prisma.savedOutfitSync.updateMany({
      where: { id: params.id, supabaseUserId: params.supabaseUserId, syncVersion: params.baseVersion },
      data: {
        requestId: params.requestId,
        savedAt: params.savedAt,
        input: params.input as never,
        recommendation: params.recommendation as never,
        syncVersion: { increment: 1 },
        deletedAt: null,
      },
    });
    const existing = await prisma.savedOutfitSync.findFirst({
      where: { id: params.id, supabaseUserId: params.supabaseUserId },
    });
    if (result.count > 0) return { status: 'applied' as SyncStatus, row: existing };
    return { status: (existing ? 'conflict' : 'not_found') as SyncStatus, row: existing };
  },

  async deleteSavedOutfitVersioned(params: { id: string; supabaseUserId: string; baseVersion: number }) {
    const result = await prisma.savedOutfitSync.updateMany({
      where: { id: params.id, supabaseUserId: params.supabaseUserId, syncVersion: params.baseVersion },
      data: { deletedAt: new Date(), syncVersion: { increment: 1 } },
    });
    const existing = await prisma.savedOutfitSync.findFirst({
      where: { id: params.id, supabaseUserId: params.supabaseUserId },
    });
    if (result.count > 0) return { status: 'applied' as SyncStatus, row: existing };
    return { status: (existing ? 'conflict' : 'not_found') as SyncStatus, row: existing };
  },

  // ── Week plan ──────────────────────────────────────────────────────────

  async findAllWeekPlanItems(supabaseUserId: string) {
    return prisma.weekPlanSync.findMany({
      where: { supabaseUserId, deletedAt: null },
      orderBy: { dayKey: 'asc' },
    });
  },

  async findAllWeekPlanItemsIncludingDeleted(supabaseUserId: string) {
    return prisma.weekPlanSync.findMany({
      where: { supabaseUserId },
      orderBy: { dayKey: 'asc' },
    });
  },

  // `supabaseUserId_dayKey` is the compound unique key — Prisma's upsert
  // `where` can only ever match a row already belonging to
  // params.supabaseUserId (always server-derived, never client-supplied),
  // so no cross-user collision path exists here (unlike upsertSavedOutfit
  // above, which needs the ownership-scoped-update-then-create dance).
  async upsertWeekPlanItem(params: {
    supabaseUserId: string;
    dayKey: string;
    dayLabel: string;
    requestId: string;
    assignedAt: string;
    input: unknown;
    recommendation: unknown;
  }) {
    return prisma.weekPlanSync.upsert({
      where: { supabaseUserId_dayKey: { supabaseUserId: params.supabaseUserId, dayKey: params.dayKey } },
      create: { ...params, input: params.input as never, recommendation: params.recommendation as never },
      update: {
        dayLabel: params.dayLabel,
        requestId: params.requestId,
        assignedAt: params.assignedAt,
        input: params.input as never,
        recommendation: params.recommendation as never,
        syncVersion: { increment: 1 },
        deletedAt: null,
      },
    });
  },

  // Soft-delete, preserving the compound (supabaseUserId, dayKey) identity
  // rather than freeing the dayKey for an unrelated future row. The
  // `deletedAt: null` WHERE guard makes a repeated legacy clear idempotent.
  async deleteWeekPlanItem(dayKey: string, supabaseUserId: string) {
    await prisma.weekPlanSync.updateMany({
      where: { dayKey, supabaseUserId, deletedAt: null },
      data: { deletedAt: new Date(), syncVersion: { increment: 1 } },
    });
  },

  async createWeekPlanItem(params: {
    supabaseUserId: string;
    dayKey: string;
    dayLabel: string;
    requestId: string;
    assignedAt: string;
    input: unknown;
    recommendation: unknown;
  }) {
    try {
      const row = await prisma.weekPlanSync.create({
        data: { ...params, input: params.input as never, recommendation: params.recommendation as never },
      });
      return { status: 'created' as SyncStatus, row };
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      const existing = await prisma.weekPlanSync.findUnique({
        where: { supabaseUserId_dayKey: { supabaseUserId: params.supabaseUserId, dayKey: params.dayKey } },
      });
      return { status: 'create_conflict' as SyncStatus, row: existing };
    }
  },

  async updateWeekPlanItemVersioned(params: {
    supabaseUserId: string;
    dayKey: string;
    baseVersion: number;
    dayLabel: string;
    requestId: string;
    assignedAt: string;
    input: unknown;
    recommendation: unknown;
  }) {
    const result = await prisma.weekPlanSync.updateMany({
      where: { supabaseUserId: params.supabaseUserId, dayKey: params.dayKey, syncVersion: params.baseVersion },
      data: {
        dayLabel: params.dayLabel,
        requestId: params.requestId,
        assignedAt: params.assignedAt,
        input: params.input as never,
        recommendation: params.recommendation as never,
        syncVersion: { increment: 1 },
        deletedAt: null,
      },
    });
    const existing = await prisma.weekPlanSync.findUnique({
      where: { supabaseUserId_dayKey: { supabaseUserId: params.supabaseUserId, dayKey: params.dayKey } },
    });
    if (result.count > 0) return { status: 'applied' as SyncStatus, row: existing };
    return { status: (existing ? 'conflict' : 'not_found') as SyncStatus, row: existing };
  },

  async deleteWeekPlanItemVersioned(params: { supabaseUserId: string; dayKey: string; baseVersion: number }) {
    const result = await prisma.weekPlanSync.updateMany({
      where: { supabaseUserId: params.supabaseUserId, dayKey: params.dayKey, syncVersion: params.baseVersion },
      data: { deletedAt: new Date(), syncVersion: { increment: 1 } },
    });
    const existing = await prisma.weekPlanSync.findUnique({
      where: { supabaseUserId_dayKey: { supabaseUserId: params.supabaseUserId, dayKey: params.dayKey } },
    });
    if (result.count > 0) return { status: 'applied' as SyncStatus, row: existing };
    return { status: (existing ? 'conflict' : 'not_found') as SyncStatus, row: existing };
  },

  // Used by backend/src/modules/outfits/outfits.repository.ts's
  // findProtectedRequestIds to decide which OutfitRequest rows are
  // "protected" (favourited or week-planned) before a history-pruning
  // sweep deletes old requests. Previously a raw `$queryRaw` against
  // `saved_outfits`/`week_plan` table names that don't exist in this
  // database at all (see that function's own comment) — now a real query
  // against these Prisma models.
  async findProtectedRequestIds(requestIds: string[]): Promise<Set<string>> {
    if (requestIds.length === 0) return new Set();
    const [savedRows, weekRows] = await Promise.all([
      prisma.savedOutfitSync.findMany({
        where: { requestId: { in: requestIds }, deletedAt: null },
        select: { requestId: true },
      }),
      prisma.weekPlanSync.findMany({
        where: { requestId: { in: requestIds }, deletedAt: null },
        select: { requestId: true },
      }),
    ]);
    return new Set([...savedRows, ...weekRows].map((row) => row.requestId));
  },
};
