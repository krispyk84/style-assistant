import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import { closetAuditRuns, closetAuditResults } from '../schema';
import {
  getClosetItemById,
  createClosetItem,
  updateClosetItem,
} from '../repositories/closet-items.repository';

// ── Why this file exists ─────────────────────────────────────────────────────
// Item 2 P1 — wardrobe audit. Migration 0004 adds the five audit columns
// (length / structured_subtype / layering_role / closure / collar) to
// closet_items plus the closet_audit_runs / closet_audit_results tables.
// These tests pin the round-trip through the real migrated SQLite engine
// (createTestDb runs the generated migration SQL) — including that a row
// written without the new columns reads back null, i.e. pre-0004 rows
// stay valid and "not yet audited".

function freshItem(overrides: Partial<Parameters<typeof createClosetItem>[0]> = {}) {
  const now = new Date();
  return {
    id: overrides.id ?? `item-${Math.random().toString(36).slice(2)}`,
    title: 'Grey wool-blend overcoat',
    category: 'Coat',
    savedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('closet_items audit columns (migration 0004)', () => {
  it('persists and reads back all five audit fields', async () => {
    const db: TestDb = createTestDb();
    const created = await createClosetItem(
      freshItem({
        length: 'knee',
        structuredSubtype: 'overcoat',
        layeringRole: 'outer',
        closure: 'button',
        collar: 'notch-lapel',
      }),
      db,
    );
    expect(created.length).toBe('knee');
    expect(created.structuredSubtype).toBe('overcoat');
    expect(created.layeringRole).toBe('outer');
    expect(created.closure).toBe('button');
    expect(created.collar).toBe('notch-lapel');

    const fetched = await getClosetItemById(created.id, db);
    expect(fetched?.length).toBe('knee');
    expect(fetched?.structuredSubtype).toBe('overcoat');
  });

  it('defaults all five audit fields to null for rows written without them (pre-0004 rows)', async () => {
    const db: TestDb = createTestDb();
    const created = await createClosetItem(freshItem({}), db);
    expect(created.length).toBeNull();
    expect(created.structuredSubtype).toBeNull();
    expect(created.layeringRole).toBeNull();
    expect(created.closure).toBeNull();
    expect(created.collar).toBeNull();
  });

  it('updates audit fields without touching title or category', async () => {
    const db: TestDb = createTestDb();
    const created = await createClosetItem(freshItem({}), db);
    const updated = await updateClosetItem(
      created.id,
      { structuredSubtype: 'overcoat', length: 'knee' },
      db,
    );
    expect(updated?.structuredSubtype).toBe('overcoat');
    expect(updated?.length).toBe('knee');
    // The audit never rewrites these — they stay exactly as recorded.
    expect(updated?.title).toBe('Grey wool-blend overcoat');
    expect(updated?.category).toBe('Coat');
  });
});

describe('closet_audit_runs / closet_audit_results tables (migration 0004)', () => {
  it('the tables exist and accept rows', async () => {
    const db: TestDb = createTestDb();
    const now = new Date();
    const item = await createClosetItem(freshItem({}), db);
    await db.insert(closetAuditRuns).values({
      id: 'run-1',
      mode: 'review-queue',
      status: 'completed',
      totalItems: 1,
      analyzedItems: 1,
      appliedItems: 0,
      pendingItems: 1,
      skippedItems: 0,
      startedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(closetAuditResults).values({
      id: 'result-1',
      runId: 'run-1',
      closetItemId: item.id,
      status: 'pending',
      structuredSubtype: 'overcoat',
      length: 'knee',
      confidence: 92,
      createdAt: now,
      updatedAt: now,
    });
    const rows = await db.select().from(closetAuditResults);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('pending');
    expect(rows[0]?.structuredSubtype).toBe('overcoat');
  });
});
