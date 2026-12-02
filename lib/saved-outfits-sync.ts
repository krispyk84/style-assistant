import { createApiClient } from '@/lib/api/api-client';
import type { SavedOutfit } from '@/types/style';

// Self-hosting migration: replaces direct-Supabase PostgREST + RPC access to
// the `saved_outfits` table (lib/supabase-data.ts's fetchSavedOutfitsFromSupabase
// / *ViaRpc functions) with calls through our own backend
// (outfit-history-sync module) instead — mirrors lib/closet-outfit-sync.ts's
// backend-calling pattern exactly, since saved-outfits no longer has a
// direct-Supabase table to attach to.

export async function fetchSavedOutfitsFromBackend(): Promise<SavedOutfit[]> {
  const response = await createApiClient().request<{ items: SavedOutfit[] }>('/saved-outfits-sync');
  if (!response.success || !response.data) return [];
  return response.data.items;
}

export async function upsertSavedOutfitToBackend(outfit: SavedOutfit): Promise<void> {
  const response = await createApiClient().request('/saved-outfits-sync', { method: 'POST', body: outfit });
  if (!response.success) throw new Error(response.error?.message ?? 'Failed to upsert saved outfit.');
}

export async function deleteSavedOutfitFromBackend(id: string): Promise<void> {
  const response = await createApiClient().request(`/saved-outfits-sync/${id}`, { method: 'DELETE' });
  if (!response.success) throw new Error(response.error?.message ?? 'Failed to delete saved outfit.');
}

// ── /version-aware endpoint wrappers (reconciliation execution) ───────────
// Thin, purely mechanical wrappers mapping {status, item} response bodies
// into the small structural result shape lib/reconciliation-executor.ts's
// DomainAdapter expects — same shape lib/supabase-data.ts's RPC wrappers
// already produced, so lib/reconciliation-adapters.ts's savedOutfitAdapter
// needs no changes beyond its import source.

type SavedOutfitMutationStatus = 'created' | 'create_conflict' | 'applied' | 'conflict' | 'not_found';

export type SavedOutfitMutationResult = {
  status: SavedOutfitMutationStatus;
  version: number | null;
  deletedAt: string | null;
  content: SavedOutfit | null;
};

type SavedOutfitItemBody = { id: string; requestId: string; savedAt: string; input: SavedOutfit['input']; recommendation: SavedOutfit['recommendation']; syncVersion: number; deletedAt: string | null };

function normalizeSavedOutfitMutationBody(body: { status: SavedOutfitMutationStatus; item: SavedOutfitItemBody | null } | null | undefined): SavedOutfitMutationResult {
  const status = body?.status ?? 'not_found';
  const item = body?.item;
  if (!item) return { status, version: null, deletedAt: null, content: null };
  return {
    status,
    version: item.syncVersion,
    deletedAt: item.deletedAt,
    content: { id: item.id, requestId: item.requestId, savedAt: item.savedAt, input: item.input, recommendation: item.recommendation },
  };
}

export async function createSavedOutfitViaBackend(outfit: SavedOutfit): Promise<SavedOutfitMutationResult> {
  const response = await createApiClient().request<{ status: SavedOutfitMutationStatus; item: SavedOutfitItemBody | null }>(
    '/saved-outfits-sync/version-aware',
    { method: 'POST', body: outfit },
  );
  if (!response.success) throw new Error(response.error?.message ?? 'Failed to create saved outfit (version-aware).');
  return normalizeSavedOutfitMutationBody(response.data);
}

export async function updateSavedOutfitViaBackend(outfit: SavedOutfit, baseVersion: number): Promise<SavedOutfitMutationResult> {
  const response = await createApiClient().request<{ status: SavedOutfitMutationStatus; item: SavedOutfitItemBody | null }>(
    `/saved-outfits-sync/${outfit.id}/version-aware`,
    { method: 'PATCH', body: { baseVersion, requestId: outfit.requestId, savedAt: outfit.savedAt, input: outfit.input, recommendation: outfit.recommendation } },
  );
  if (!response.success) throw new Error(response.error?.message ?? 'Failed to update saved outfit (version-aware).');
  return normalizeSavedOutfitMutationBody(response.data);
}

export async function deleteSavedOutfitViaBackend(id: string, baseVersion: number): Promise<SavedOutfitMutationResult> {
  const response = await createApiClient().request<{ status: SavedOutfitMutationStatus; item: SavedOutfitItemBody | null }>(
    `/saved-outfits-sync/${id}/version-aware?baseVersion=${baseVersion}`,
    { method: 'DELETE' },
  );
  if (!response.success) throw new Error(response.error?.message ?? 'Failed to delete saved outfit (version-aware).');
  return normalizeSavedOutfitMutationBody(response.data);
}

// Reconciliation-only server read: includes tombstoned rows and
// syncVersion/deletedAt. Never use for an ordinary UI list —
// fetchSavedOutfitsFromBackend above already filters deletedAt for that.
export type SavedOutfitServerSnapshot = SavedOutfit & { syncVersion: number; deletedAt: string | null };

// Throws on failure (route missing, auth failure, network error) instead of
// resolving to `[]` — same rationale as the direct-Supabase version this
// replaces: this function's only caller is
// lib/saved-outfits-reconciliation.ts's fetchServerSnapshots, and treating a
// failed read as "zero server records" would let reconcileDomainRecords
// proceed against a false empty-server picture instead of aborting the run.
export async function fetchSavedOutfitsForReconciliation(): Promise<SavedOutfitServerSnapshot[]> {
  const response = await createApiClient().request<{ items: SavedOutfitServerSnapshot[] }>('/saved-outfits-sync/for-reconciliation');
  if (!response.success || !response.data) {
    throw new Error(`fetchSavedOutfitsForReconciliation failed: ${response.error?.message ?? 'unknown error'}`);
  }
  return response.data.items;
}
