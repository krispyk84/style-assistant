import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import { getMonthlyAiCostTotal } from '../repositories/ai-usage-entries.repository';
import { aiUsageEntries } from '../schema';

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

describe('ai-usage-entries.repository', () => {
  it('sums only entries from the current month', async () => {
    const db: TestDb = createTestDb();
    const now = new Date();
    await db.insert(aiUsageEntries).values([
      { id: 'a', monthKey: currentMonthKey(), feature: 'outfit-generation', model: 'gpt-4o-mini', costUsd: 0.01, createdAt: now },
      { id: 'b', monthKey: currentMonthKey(), feature: 'outfit-sketch', model: 'gpt-image-2.6-sunburst', costUsd: 0.018, createdAt: now },
      { id: 'c', monthKey: '2000-01', feature: 'outfit-generation', model: 'gpt-4o-mini', costUsd: 99, createdAt: now },
    ]);

    const total = await getMonthlyAiCostTotal(db);
    expect(total).toBeCloseTo(0.028, 5);
  });

  it('returns 0 when there are no entries at all', async () => {
    const db: TestDb = createTestDb();
    expect(await getMonthlyAiCostTotal(db)).toBe(0);
  });
});
