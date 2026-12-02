import { createApiClient } from '@/lib/api/api-client';
import type { WeekPlannedOutfit } from '@/types/style';

// Self-hosting migration: replaces direct-Supabase PostgREST + RPC access to
// the `week_plan` table (lib/supabase-data.ts's fetchWeekPlanFromSupabase /
// *ViaRpc functions) with calls through our own backend
// (outfit-history-sync module) instead — see lib/saved-outfits-sync.ts's
// top-of-file comment; same reasoning, same pattern.

export async function fetchWeekPlanFromBackend(): Promise<WeekPlannedOutfit[]> {
  const response = await createApiClient().request<{ items: WeekPlannedOutfit[] }>('/week-plan-sync');
  if (!response.success || !response.data) return [];
  return response.data.items;
}

export async function upsertWeekPlanItemToBackend(item: WeekPlannedOutfit): Promise<void> {
  const response = await createApiClient().request('/week-plan-sync', { method: 'POST', body: item });
  if (!response.success) throw new Error(response.error?.message ?? 'Failed to upsert week-plan item.');
}

export async function deleteWeekPlanItemFromBackend(dayKey: string): Promise<void> {
  const response = await createApiClient().request(`/week-plan-sync/${dayKey}`, { method: 'DELETE' });
  if (!response.success) throw new Error(response.error?.message ?? 'Failed to delete week-plan item.');
}

// ── /version-aware endpoint wrappers (reconciliation execution) ───────────
// See lib/saved-outfits-sync.ts's equivalent section for the shared
// rationale — thin wrappers mapping {status, item} bodies into
// lib/reconciliation-executor.ts's DomainAdapter shape.

type WeekPlanItemMutationStatus = 'created' | 'create_conflict' | 'applied' | 'conflict' | 'not_found';

export type WeekPlanItemMutationResult = {
  status: WeekPlanItemMutationStatus;
  version: number | null;
  deletedAt: string | null;
  content: WeekPlannedOutfit | null;
};

type WeekPlanItemBody = {
  dayKey: string;
  dayLabel: string;
  requestId: string;
  assignedAt: string;
  input: WeekPlannedOutfit['input'];
  recommendation: WeekPlannedOutfit['recommendation'];
  syncVersion: number;
  deletedAt: string | null;
};

function normalizeWeekPlanItemMutationBody(body: { status: WeekPlanItemMutationStatus; item: WeekPlanItemBody | null } | null | undefined): WeekPlanItemMutationResult {
  const status = body?.status ?? 'not_found';
  const item = body?.item;
  if (!item) return { status, version: null, deletedAt: null, content: null };
  return {
    status,
    version: item.syncVersion,
    deletedAt: item.deletedAt,
    content: { dayKey: item.dayKey, dayLabel: item.dayLabel, requestId: item.requestId, assignedAt: item.assignedAt, input: item.input, recommendation: item.recommendation },
  };
}

export async function createWeekPlanItemViaBackend(item: WeekPlannedOutfit): Promise<WeekPlanItemMutationResult> {
  const response = await createApiClient().request<{ status: WeekPlanItemMutationStatus; item: WeekPlanItemBody | null }>(
    '/week-plan-sync/version-aware',
    { method: 'POST', body: item },
  );
  if (!response.success) throw new Error(response.error?.message ?? 'Failed to create week-plan item (version-aware).');
  return normalizeWeekPlanItemMutationBody(response.data);
}

export async function updateWeekPlanItemViaBackend(item: WeekPlannedOutfit, baseVersion: number): Promise<WeekPlanItemMutationResult> {
  const response = await createApiClient().request<{ status: WeekPlanItemMutationStatus; item: WeekPlanItemBody | null }>(
    `/week-plan-sync/${item.dayKey}/version-aware`,
    { method: 'PATCH', body: { baseVersion, dayLabel: item.dayLabel, requestId: item.requestId, assignedAt: item.assignedAt, input: item.input, recommendation: item.recommendation } },
  );
  if (!response.success) throw new Error(response.error?.message ?? 'Failed to update week-plan item (version-aware).');
  return normalizeWeekPlanItemMutationBody(response.data);
}

export async function deleteWeekPlanItemViaBackend(dayKey: string, baseVersion: number): Promise<WeekPlanItemMutationResult> {
  const response = await createApiClient().request<{ status: WeekPlanItemMutationStatus; item: WeekPlanItemBody | null }>(
    `/week-plan-sync/${dayKey}/version-aware?baseVersion=${baseVersion}`,
    { method: 'DELETE' },
  );
  if (!response.success) throw new Error(response.error?.message ?? 'Failed to delete week-plan item (version-aware).');
  return normalizeWeekPlanItemMutationBody(response.data);
}

// Reconciliation-only server read — see lib/saved-outfits-sync.ts's
// equivalent for the shared rationale (tombstones included, throws on
// failure rather than resolving to `[]`).
export type WeekPlanItemServerSnapshot = WeekPlannedOutfit & { syncVersion: number; deletedAt: string | null };

export async function fetchWeekPlanForReconciliation(): Promise<WeekPlanItemServerSnapshot[]> {
  const response = await createApiClient().request<{ items: WeekPlanItemServerSnapshot[] }>('/week-plan-sync/for-reconciliation');
  if (!response.success || !response.data) {
    throw new Error(`fetchWeekPlanForReconciliation failed: ${response.error?.message ?? 'unknown error'}`);
  }
  return response.data.items;
}
