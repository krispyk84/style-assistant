import { outfitHistorySyncRepository } from './outfit-history-sync.repository.js';

// Replaces direct-Supabase access to `saved_outfits`/`week_plan` (self-
// hosting migration) — see outfit-history-sync.repository.ts's top-of-file
// comment. Version-aware methods map repository rows to the same
// {status, item} shape regardless of domain — item is null only for
// 'not_found'.

function toSavedOutfitItem(
  row: { id: string; requestId: string; savedAt: Date; input: unknown; recommendation: unknown; syncVersion: number; deletedAt: Date | null } | null,
) {
  if (!row) return null;
  return {
    id: row.id,
    requestId: row.requestId,
    savedAt: row.savedAt.toISOString(),
    input: row.input,
    recommendation: row.recommendation,
    syncVersion: row.syncVersion,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

function toWeekPlanItem(
  row: {
    dayKey: string;
    dayLabel: string;
    requestId: string;
    assignedAt: Date;
    input: unknown;
    recommendation: unknown;
    syncVersion: number;
    deletedAt: Date | null;
  } | null,
) {
  if (!row) return null;
  return {
    dayKey: row.dayKey,
    dayLabel: row.dayLabel,
    requestId: row.requestId,
    assignedAt: row.assignedAt.toISOString(),
    input: row.input,
    recommendation: row.recommendation,
    syncVersion: row.syncVersion,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

export const outfitHistorySyncService = {
  async getSavedOutfits(supabaseUserId: string) {
    const rows = await outfitHistorySyncRepository.findAllSavedOutfits(supabaseUserId);
    return rows.map((row) => ({
      id: row.id,
      requestId: row.requestId,
      savedAt: row.savedAt.toISOString(),
      input: row.input,
      recommendation: row.recommendation,
    }));
  },

  /** Reconciliation-only: includes tombstoned rows and syncVersion/deletedAt. Never use for an ordinary UI list — getSavedOutfits above already filters deletedAt for that. */
  async getSavedOutfitsForReconciliation(supabaseUserId: string) {
    const rows = await outfitHistorySyncRepository.findAllSavedOutfitsIncludingDeleted(supabaseUserId);
    return rows.map((row) => ({
      id: row.id,
      requestId: row.requestId,
      savedAt: row.savedAt.toISOString(),
      input: row.input,
      recommendation: row.recommendation,
      syncVersion: row.syncVersion,
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    }));
  },

  async upsertSavedOutfit(supabaseUserId: string, payload: { id: string; requestId: string; savedAt: string; input: unknown; recommendation: unknown }) {
    await outfitHistorySyncRepository.upsertSavedOutfit({ ...payload, supabaseUserId });
  },

  async deleteSavedOutfit(supabaseUserId: string, id: string) {
    await outfitHistorySyncRepository.deleteSavedOutfit(id, supabaseUserId);
  },

  async createSavedOutfitVersioned(supabaseUserId: string, payload: { id: string; requestId: string; savedAt: string; input: unknown; recommendation: unknown }) {
    const result = await outfitHistorySyncRepository.createSavedOutfit({ ...payload, supabaseUserId });
    return { status: result.status, item: toSavedOutfitItem(result.row) };
  },

  async updateSavedOutfitVersioned(
    supabaseUserId: string,
    payload: { id: string; baseVersion: number; requestId: string; savedAt: string; input: unknown; recommendation: unknown },
  ) {
    const result = await outfitHistorySyncRepository.updateSavedOutfitVersioned({ ...payload, supabaseUserId });
    return { status: result.status, item: toSavedOutfitItem(result.row) };
  },

  async deleteSavedOutfitVersioned(supabaseUserId: string, id: string, baseVersion: number) {
    const result = await outfitHistorySyncRepository.deleteSavedOutfitVersioned({ id, supabaseUserId, baseVersion });
    return { status: result.status, item: toSavedOutfitItem(result.row) };
  },

  async getWeekPlan(supabaseUserId: string) {
    const rows = await outfitHistorySyncRepository.findAllWeekPlanItems(supabaseUserId);
    return rows.map((row) => ({
      dayKey: row.dayKey,
      dayLabel: row.dayLabel,
      requestId: row.requestId,
      assignedAt: row.assignedAt.toISOString(),
      input: row.input,
      recommendation: row.recommendation,
    }));
  },

  /** Reconciliation-only: includes tombstoned rows and syncVersion/deletedAt. Never use for an ordinary UI list — getWeekPlan above already filters deletedAt for that. */
  async getWeekPlanForReconciliation(supabaseUserId: string) {
    const rows = await outfitHistorySyncRepository.findAllWeekPlanItemsIncludingDeleted(supabaseUserId);
    return rows.map((row) => ({
      dayKey: row.dayKey,
      dayLabel: row.dayLabel,
      requestId: row.requestId,
      assignedAt: row.assignedAt.toISOString(),
      input: row.input,
      recommendation: row.recommendation,
      syncVersion: row.syncVersion,
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    }));
  },

  async upsertWeekPlanItem(
    supabaseUserId: string,
    payload: { dayKey: string; dayLabel: string; requestId: string; assignedAt: string; input: unknown; recommendation: unknown },
  ) {
    await outfitHistorySyncRepository.upsertWeekPlanItem({ ...payload, supabaseUserId });
  },

  async deleteWeekPlanItem(supabaseUserId: string, dayKey: string) {
    await outfitHistorySyncRepository.deleteWeekPlanItem(dayKey, supabaseUserId);
  },

  async createWeekPlanItemVersioned(
    supabaseUserId: string,
    payload: { dayKey: string; dayLabel: string; requestId: string; assignedAt: string; input: unknown; recommendation: unknown },
  ) {
    const result = await outfitHistorySyncRepository.createWeekPlanItem({ ...payload, supabaseUserId });
    return { status: result.status, item: toWeekPlanItem(result.row) };
  },

  async updateWeekPlanItemVersioned(
    supabaseUserId: string,
    payload: { dayKey: string; baseVersion: number; dayLabel: string; requestId: string; assignedAt: string; input: unknown; recommendation: unknown },
  ) {
    const result = await outfitHistorySyncRepository.updateWeekPlanItemVersioned({ ...payload, supabaseUserId });
    return { status: result.status, item: toWeekPlanItem(result.row) };
  },

  async deleteWeekPlanItemVersioned(supabaseUserId: string, dayKey: string, baseVersion: number) {
    const result = await outfitHistorySyncRepository.deleteWeekPlanItemVersioned({ supabaseUserId, dayKey, baseVersion });
    return { status: result.status, item: toWeekPlanItem(result.row) };
  },
};
