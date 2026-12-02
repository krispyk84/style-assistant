import { describe, it, expect, vi, beforeEach } from 'vitest';

// Self-hosting migration: replaces lib/__tests__/supabase-data-reconciliation-reads.test.ts's
// week-plan half — see lib/__tests__/saved-outfits-sync.test.ts's top-of-file
// comment for the full rationale; same pattern here.

const requestMock = vi.fn();
vi.mock('@/lib/api/api-client', () => ({
  createApiClient: () => ({ request: requestMock }),
}));

beforeEach(() => {
  requestMock.mockReset();
});

describe('fetchWeekPlanFromBackend', () => {
  it('returns the mapped items on success', async () => {
    requestMock.mockResolvedValue({
      success: true,
      data: { items: [{ dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: '2026-01-05', input: {}, recommendation: {} }] },
      error: null,
    });

    const { fetchWeekPlanFromBackend } = await import('@/lib/week-plan-sync');
    await expect(fetchWeekPlanFromBackend()).resolves.toEqual([
      { dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: '2026-01-05', input: {}, recommendation: {} },
    ]);
  });

  it('resolves to [] on failure (ordinary list read, not a reconciliation read)', async () => {
    requestMock.mockResolvedValue({ success: false, data: null, error: { code: 'HTTP_ERROR', message: 'route missing' } });

    const { fetchWeekPlanFromBackend } = await import('@/lib/week-plan-sync');
    await expect(fetchWeekPlanFromBackend()).resolves.toEqual([]);
  });
});

describe('fetchWeekPlanForReconciliation', () => {
  it('returns the mapped items (including tombstones + syncVersion) on success', async () => {
    requestMock.mockResolvedValue({
      success: true,
      data: { items: [{ dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: '2026-01-05', input: {}, recommendation: {}, syncVersion: 2, deletedAt: null }] },
      error: null,
    });

    const { fetchWeekPlanForReconciliation } = await import('@/lib/week-plan-sync');
    await expect(fetchWeekPlanForReconciliation()).resolves.toEqual([
      { dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: '2026-01-05', input: {}, recommendation: {}, syncVersion: 2, deletedAt: null },
    ]);
  });

  it('throws on failure rather than resolving to [] — a failed read must never look like "zero server records" to the reconciliation runner', async () => {
    requestMock.mockResolvedValue({ success: false, data: null, error: { code: 'HTTP_ERROR', message: 'route missing' } });

    const { fetchWeekPlanForReconciliation } = await import('@/lib/week-plan-sync');
    await expect(fetchWeekPlanForReconciliation()).rejects.toThrow('route missing');
  });
});

describe('createWeekPlanItemViaBackend / updateWeekPlanItemViaBackend / deleteWeekPlanItemViaBackend', () => {
  const item = { dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: '2026-01-05', input: {}, recommendation: {} } as unknown as import('@/types/style').WeekPlannedOutfit;

  it('normalizes a {status, item} body into the DomainAdapter RpcMutationResult shape', async () => {
    requestMock.mockResolvedValue({
      success: true,
      data: { status: 'applied', item: { dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: '2026-01-05', input: {}, recommendation: {}, syncVersion: 4, deletedAt: null } },
      error: null,
    });

    const { updateWeekPlanItemViaBackend } = await import('@/lib/week-plan-sync');
    await expect(updateWeekPlanItemViaBackend(item, 3)).resolves.toEqual({
      status: 'applied',
      version: 4,
      deletedAt: null,
      content: { dayKey: 'mon', dayLabel: 'Monday', requestId: 'r1', assignedAt: '2026-01-05', input: {}, recommendation: {} },
    });
  });

  it('normalizes a null item (not_found) to a null-content result', async () => {
    requestMock.mockResolvedValue({ success: true, data: { status: 'not_found', item: null }, error: null });

    const { deleteWeekPlanItemViaBackend } = await import('@/lib/week-plan-sync');
    await expect(deleteWeekPlanItemViaBackend('mon', 3)).resolves.toEqual({ status: 'not_found', version: null, deletedAt: null, content: null });
  });

  it('throws when the request itself fails', async () => {
    requestMock.mockResolvedValue({ success: false, data: null, error: { code: 'HTTP_ERROR', message: 'offline' } });

    const { createWeekPlanItemViaBackend } = await import('@/lib/week-plan-sync');
    await expect(createWeekPlanItemViaBackend(item)).rejects.toThrow('offline');
  });
});
