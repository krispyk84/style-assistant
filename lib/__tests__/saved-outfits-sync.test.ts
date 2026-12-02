import { describe, it, expect, vi, beforeEach } from 'vitest';

// Self-hosting migration: replaces lib/__tests__/supabase-data-reconciliation-reads.test.ts's
// saved-outfits half — that file tested direct-Supabase functions
// (fetchSavedOutfitsFromSupabase/fetchSavedOutfitsForReconciliation) which
// no longer exist; the behavior they guarded (deleted_at/syncVersion
// filtering) now lives server-side (see
// backend/src/modules/outfit-history-sync/__tests__/outfit-history-sync.repository.test.ts).
// What's left to prove client-side is this file's own HTTP contract —
// mirrors lib/__tests__/closet-outfit-sync-reconciliation-reads.test.ts's
// pattern exactly (same throw-on-failure rationale: a failed
// reconciliation read must never look like "zero server records").

const requestMock = vi.fn();
vi.mock('@/lib/api/api-client', () => ({
  createApiClient: () => ({ request: requestMock }),
}));

beforeEach(() => {
  requestMock.mockReset();
});

describe('fetchSavedOutfitsFromBackend', () => {
  it('returns the mapped items on success', async () => {
    requestMock.mockResolvedValue({ success: true, data: { items: [{ id: 's1', requestId: 'r1', savedAt: '2026-01-01', input: {}, recommendation: {} }] }, error: null });

    const { fetchSavedOutfitsFromBackend } = await import('@/lib/saved-outfits-sync');
    await expect(fetchSavedOutfitsFromBackend()).resolves.toEqual([{ id: 's1', requestId: 'r1', savedAt: '2026-01-01', input: {}, recommendation: {} }]);
  });

  it('resolves to [] on failure (ordinary list read, not a reconciliation read)', async () => {
    requestMock.mockResolvedValue({ success: false, data: null, error: { code: 'HTTP_ERROR', message: 'route missing' } });

    const { fetchSavedOutfitsFromBackend } = await import('@/lib/saved-outfits-sync');
    await expect(fetchSavedOutfitsFromBackend()).resolves.toEqual([]);
  });
});

describe('fetchSavedOutfitsForReconciliation', () => {
  it('returns the mapped items (including tombstones + syncVersion) on success', async () => {
    requestMock.mockResolvedValue({
      success: true,
      data: { items: [{ id: 's1', requestId: 'r1', savedAt: '2026-01-01', input: {}, recommendation: {}, syncVersion: 2, deletedAt: null }] },
      error: null,
    });

    const { fetchSavedOutfitsForReconciliation } = await import('@/lib/saved-outfits-sync');
    await expect(fetchSavedOutfitsForReconciliation()).resolves.toEqual([
      { id: 's1', requestId: 'r1', savedAt: '2026-01-01', input: {}, recommendation: {}, syncVersion: 2, deletedAt: null },
    ]);
  });

  it('throws on failure rather than resolving to [] — a failed read must never look like "zero server records" to the reconciliation runner', async () => {
    requestMock.mockResolvedValue({ success: false, data: null, error: { code: 'HTTP_ERROR', message: 'route missing' } });

    const { fetchSavedOutfitsForReconciliation } = await import('@/lib/saved-outfits-sync');
    await expect(fetchSavedOutfitsForReconciliation()).rejects.toThrow('route missing');
  });
});

describe('createSavedOutfitViaBackend / updateSavedOutfitViaBackend / deleteSavedOutfitViaBackend', () => {
  const outfit = { id: 's1', requestId: 'r1', savedAt: '2026-01-01', input: {}, recommendation: {} } as unknown as import('@/types/style').SavedOutfit;

  it('normalizes a {status, item} body into the DomainAdapter RpcMutationResult shape', async () => {
    requestMock.mockResolvedValue({
      success: true,
      data: { status: 'created', item: { id: 's1', requestId: 'r1', savedAt: '2026-01-01', input: {}, recommendation: {}, syncVersion: 1, deletedAt: null } },
      error: null,
    });

    const { createSavedOutfitViaBackend } = await import('@/lib/saved-outfits-sync');
    await expect(createSavedOutfitViaBackend(outfit)).resolves.toEqual({
      status: 'created',
      version: 1,
      deletedAt: null,
      content: { id: 's1', requestId: 'r1', savedAt: '2026-01-01', input: {}, recommendation: {} },
    });
  });

  it('normalizes a null item (not_found) to a null-content result', async () => {
    requestMock.mockResolvedValue({ success: true, data: { status: 'not_found', item: null }, error: null });

    const { deleteSavedOutfitViaBackend } = await import('@/lib/saved-outfits-sync');
    await expect(deleteSavedOutfitViaBackend('s1', 3)).resolves.toEqual({ status: 'not_found', version: null, deletedAt: null, content: null });
  });

  it('throws when the request itself fails', async () => {
    requestMock.mockResolvedValue({ success: false, data: null, error: { code: 'HTTP_ERROR', message: 'offline' } });

    const { updateSavedOutfitViaBackend } = await import('@/lib/saved-outfits-sync');
    await expect(updateSavedOutfitViaBackend(outfit, 1)).rejects.toThrow('offline');
  });
});
