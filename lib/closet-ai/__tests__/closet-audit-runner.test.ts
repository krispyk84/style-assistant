import { describe, expect, it, vi } from 'vitest';

import { createTestDb, type TestDb } from '@/lib/db/__tests__/test-db';

// The runner imports the audit service (which imports the real OpenAI
// client and the expo-file-system-backed image reader) — both pull in
// react-native under vitest, so they are mocked here. The runner tests
// pass a stub `analyze` anyway, so the real vision call is never made.
vi.mock('@/lib/ai/openai-client', () => ({
  openAiClient: { createStructuredResponse: vi.fn() },
}));
vi.mock('../closet-ai-service', () => ({
  localImageToDataUrl: vi.fn(),
}));
import { createClosetItem, getClosetItemById } from '@/lib/db/repositories/closet-items.repository';
import {
  getAuditResultsForRun,
  getPendingAuditResults,
} from '@/lib/db/repositories/closet-audit.repository';
import { runClosetAudit } from '../closet-audit-runner';

// Item 2 P1 — the audit runner, end to end against the real migrated
// SQLite engine: mode discipline (review-queue queues, auto-apply
// writes, unset queues), skip reasons, sanitization of invalid values,
// and resumability (no second vision call for an already-applied item).

function freshItem(id: string, overrides: Record<string, unknown> = {}) {
  const now = new Date();
  return {
    id,
    title: 'Grey wool-blend overcoat',
    category: 'Coat',
    savedAt: now,
    createdAt: now,
    updatedAt: now,
    uploadedImagePath: `closet-item-upload/${id}.jpg`,
    ...overrides,
  };
}

async function analyzeImpl(input: { title: string }) {
  if (input.title.includes('overcoat')) {
    return {
      length: 'knee',
      structuredSubtype: 'overcoat',
      layeringRole: 'outer',
      closure: 'button',
      collar: 'notch-lapel',
      confidence: 92,
    };
  }
  if (input.title.includes('Chelsea')) {
    return {
      length: null,
      structuredSubtype: 'chelsea',
      layeringRole: null,
      closure: 'slip-on',
      collar: null,
      confidence: 88,
    };
  }
  // The model invents wrong-group values for this one — the runner must
  // sanitize them away, not store them. Note 'button' IS a valid closure
  // for boots, so that one field survives; the rest are dropped.
  if (input.title.includes('mystery')) {
    return {
      length: 'knee',
      structuredSubtype: 'overcoat',
      layeringRole: 'outer',
      closure: 'button',
      collar: 'notch-lapel',
      confidence: 70,
    };
  }
  return {
    length: null,
    structuredSubtype: null,
    layeringRole: null,
    closure: null,
    collar: null,
    confidence: 50,
  };
}

// Fresh mock per test — the shared implementation above is a plain
// function so call counts never leak between tests.
const freshAnalyze = () => vi.fn(analyzeImpl);

describe('runClosetAudit', () => {
  it('review-queue mode: analyzes, queues pending results, and writes NOTHING to closet_items', async () => {
    const db: TestDb = createTestDb();
    await createClosetItem(freshItem('item-1'), db);
    await createClosetItem(
      freshItem('item-2', { title: 'Brown suede Chelsea boots', category: 'Boots' }),
      db,
    );

    const summary = await runClosetAudit({
      database: db,
      mode: 'review-queue',
      resolveImageUri: (path) => `file:///${path}`,
      analyze: freshAnalyze(),
    });

    expect(summary).toEqual({ runId: expect.any(String), mode: 'review-queue', total: 2, analyzed: 2, applied: 0, pending: 2, skipped: 0 });

    const pending = await getPendingAuditResults(db);
    expect(pending).toHaveLength(2);
    expect(pending.map((r) => r.structuredSubtype).sort()).toEqual(['chelsea', 'overcoat']);

    // The items themselves are untouched — the audit is non-destructive.
    expect((await getClosetItemById('item-1', db))?.structuredSubtype).toBeNull();
    expect((await getClosetItemById('item-2', db))?.structuredSubtype).toBeNull();
  });

  it('auto-apply mode: writes sanitized suggestions to the item rows and marks results applied', async () => {
    const db: TestDb = createTestDb();
    await createClosetItem(freshItem('item-1'), db);

    const summary = await runClosetAudit({
      database: db,
      mode: 'auto-apply',
      resolveImageUri: (path) => `file:///${path}`,
      analyze: freshAnalyze(),
    });
    expect(summary.applied).toBe(1);
    expect(summary.pending).toBe(0);

    const item = await getClosetItemById('item-1', db);
    expect(item?.structuredSubtype).toBe('overcoat');
    expect(item?.length).toBe('knee');
    expect(item?.layeringRole).toBe('outer');
    // Title/category untouched by the apply.
    expect(item?.title).toBe('Grey wool-blend overcoat');
    expect(item?.category).toBe('Coat');

    const results = await getAuditResultsForRun(summary.runId, db);
    expect(results[0]?.status).toBe('applied');
  });

  it('unset mode (the default until Karim picks): queues like review-queue, applies nothing', async () => {
    const db: TestDb = createTestDb();
    await createClosetItem(freshItem('item-1'), db);

    const summary = await runClosetAudit({
      database: db,
      mode: 'unset',
      resolveImageUri: (path) => `file:///${path}`,
      analyze: freshAnalyze(),
    });
    expect(summary.pending).toBe(1);
    expect(summary.applied).toBe(0);
    expect((await getClosetItemById('item-1', db))?.structuredSubtype).toBeNull();
  });

  it('skips items with no photo (no-image) and never calls the vision model for them', async () => {
    const db: TestDb = createTestDb();
    await createClosetItem(
      freshItem('item-1', { uploadedImagePath: null, sketchImagePath: null }),
      db,
    );
    const analyze = vi.fn();
    const summary = await runClosetAudit({
      database: db,
      mode: 'review-queue',
      resolveImageUri: (path) => `file:///${path}`,
      analyze,
    });
    expect(summary.skipped).toBe(1);
    expect(summary.analyzed).toBe(0);
    expect(analyze).not.toHaveBeenCalled();
    const results = await getAuditResultsForRun(summary.runId, db);
    expect(results[0]?.status).toBe('skipped');
    expect(results[0]?.skipReason).toBe('no-image');
  });

  it('sanitizes a wrong-group suggestion instead of storing it — an overcoat subtype on boots is dropped, not coerced', async () => {
    const db: TestDb = createTestDb();
    await createClosetItem(
      freshItem('item-1', { title: 'mystery boots', category: 'Boots' }),
      db,
    );
    const summary = await runClosetAudit({
      database: db,
      mode: 'review-queue',
      resolveImageUri: (path) => `file:///${path}`,
      analyze: freshAnalyze(),
    });
    // Only the one field valid for boots survives sanitization: 'button'
    // is a legitimate boot closure. The overcoat subtype, knee length,
    // outer layering role and notch lapel are all dropped, not coerced.
    expect(summary.analyzed).toBe(1);
    expect(summary.pending).toBe(1);
    const results = await getAuditResultsForRun(summary.runId, db);
    expect(results[0]?.status).toBe('pending');
    expect(results[0]?.closure).toBe('button');
    expect(results[0]?.structuredSubtype).toBeNull();
    expect(results[0]?.length).toBeNull();
    expect(results[0]?.layeringRole).toBeNull();
    expect(results[0]?.collar).toBeNull();
  });

  it('records nothing-determinable when the model returns no usable field at all', async () => {
    const db: TestDb = createTestDb();
    await createClosetItem(
      freshItem('item-1', { title: 'plain black belt', category: 'Belt' }),
      db,
    );
    const summary = await runClosetAudit({
      database: db,
      mode: 'review-queue',
      resolveImageUri: (path) => `file:///${path}`,
      analyze: freshAnalyze(),
    });
    expect(summary.skipped).toBe(1);
    expect(summary.analyzed).toBe(0);
    const results = await getAuditResultsForRun(summary.runId, db);
    expect(results[0]?.skipReason).toBe('nothing-determinable');
  });

  it('resumes: a second run does not re-analyze an already-applied item', async () => {
    const db: TestDb = createTestDb();
    await createClosetItem(freshItem('item-1'), db);
    const analyze = freshAnalyze();

    await runClosetAudit({
      database: db,
      mode: 'auto-apply',
      resolveImageUri: (path) => `file:///${path}`,
      analyze,
    });
    expect(analyze).toHaveBeenCalledTimes(1);

    const second = await runClosetAudit({
      database: db,
      mode: 'auto-apply',
      resolveImageUri: (path) => `file:///${path}`,
      analyze,
    });
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(second.skipped).toBe(1);
    expect(second.analyzed).toBe(0);
  });
});
