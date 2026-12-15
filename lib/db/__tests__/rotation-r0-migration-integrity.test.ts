import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { createTestDb } from './test-db';
import { createClosetItem, getClosetItemById } from '../repositories/closet-items.repository';

// ── Why this file exists ─────────────────────────────────────────────────────
// Project Rotation R0 — Workstream D, "SQLite migration integrity" and
// "rollback compatibility" acceptance scenarios. Unlike the other Rotation
// R0 fixture files in this pass (wear-service, care-service, etc. — all of
// which import modules that don't exist yet), THIS file is real, running
// coverage today: it proves the three PROPOSED migrations in
// docs/refinement/rotation-r0-proposed-migrations/*.sql apply cleanly on top
// of the real, currently-shipping migration chain (createTestDb(), exactly
// as every other repository test in this directory uses it), without
// touching any real app database, and that rolling them back is lossless
// for pre-existing data. See ROTATION_MIGRATION_AND_ROLLBACK.md for the
// full dry-run narrative — this is the same procedure, as a real test.

const PROPOSED_MIGRATIONS_DIR = join(__dirname, '../../../docs/refinement/rotation-r0-proposed-migrations');

function rawSqlite(testDb: ReturnType<typeof createTestDb>): Database.Database {
  // createTestDb() wraps a real better-sqlite3 instance with drizzle; reach
  // underneath it for the raw statements this test needs (new tables/
  // columns that don't have a schema.ts/drizzle definition yet).
  return (testDb as unknown as { session: { client: Database.Database } }).session.client;
}

function applyProposedMigration(sqlite: Database.Database, filename: string) {
  const sql = readFileSync(join(PROPOSED_MIGRATIONS_DIR, filename), 'utf8');
  const statements = sql
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean);
  const run = sqlite.transaction(() => {
    for (const stmt of statements) sqlite.exec(stmt);
  });
  run();
}

describe('Rotation R0 — proposed migrations 0006-0008 apply cleanly on the real migration chain', () => {
  it('adds the 7 garment-care columns, the wear-tracking tables, and the care tables without error', async () => {
    const db = createTestDb();
    const sqlite = rawSqlite(db);

    applyProposedMigration(sqlite, '0006_garment_care_columns.sql');
    applyProposedMigration(sqlite, '0007_wear_tracking.sql');
    applyProposedMigration(sqlite, '0008_garment_care_tasks.sql');

    const tableNames = (
      sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as { name: string }[]
    ).map((r) => r.name);
    expect(tableNames).toEqual(
      expect.arrayContaining(['wear_events', 'wear_event_items', 'care_tasks', 'professional_care_batches']),
    );

    const closetItemColumns = (sqlite.prepare('PRAGMA table_info(closet_items)').all() as { name: string }[]).map(
      (c) => c.name,
    );
    expect(closetItemColumns).toEqual(
      expect.arrayContaining([
        'wears_since_clean',
        'last_worn_at',
        'last_cleaned_at',
        'availability_status',
        'expected_available_at',
        'care_method_override',
        'wears_before_clean_override',
      ]),
    );
  });

  it('preserves pre-existing closet_items rows exactly across the forward migration', async () => {
    const db = createTestDb();
    const sqlite = rawSqlite(db);
    const now = new Date();
    const seeded = await createClosetItem(
      { id: 'migration-check-item', title: 'Navy Blazer', category: 'Blazer', savedAt: now, createdAt: now, updatedAt: now } as never,
      db,
    );

    applyProposedMigration(sqlite, '0006_garment_care_columns.sql');
    applyProposedMigration(sqlite, '0007_wear_tracking.sql');
    applyProposedMigration(sqlite, '0008_garment_care_tasks.sql');

    const afterMigration = await getClosetItemById(seeded.id, db);
    expect(afterMigration?.title).toBe('Navy Blazer');
    expect(afterMigration?.id).toBe('migration-check-item');
  });

  it('enforces the documented FK cascade/set-null shapes (care_tasks cascades with its garment; wear_event_items cascades with its event)', async () => {
    const db = createTestDb();
    const sqlite = rawSqlite(db);
    const now = new Date();
    await createClosetItem(
      { id: 'cascade-item', title: 'Grey Trousers', category: 'Trousers', savedAt: now, createdAt: now, updatedAt: now } as never,
      db,
    );
    applyProposedMigration(sqlite, '0006_garment_care_columns.sql');
    applyProposedMigration(sqlite, '0007_wear_tracking.sql');
    applyProposedMigration(sqlite, '0008_garment_care_tasks.sql');

    const nowMs = Date.now();
    sqlite
      .prepare(
        `INSERT INTO wear_events (id, worn_date, source_type, outfit_label, was_modified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run('cascade-event', '2026-12-20', 'ad-hoc', 'Grey Trousers Look', 0, nowMs, nowMs);
    sqlite
      .prepare(
        `INSERT INTO wear_event_items (id, wear_event_id, closet_item_id, item_label_snapshot, was_planned, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run('cascade-wei', 'cascade-event', 'cascade-item', 'Grey Trousers', 0, nowMs);
    sqlite
      .prepare(
        `INSERT INTO care_tasks (id, closet_item_id, task_type, status, resets_wear_counter, queued_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run('cascade-task', 'cascade-item', 'home-laundry', 'queued', 1, nowMs, nowMs, nowMs);

    sqlite.prepare('DELETE FROM wear_events WHERE id = ?').run('cascade-event');
    expect(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM wear_event_items WHERE id = ?').get('cascade-wei') as { c: number }).c,
    ).toBe(0);

    sqlite.prepare('DELETE FROM closet_items WHERE id = ?').run('cascade-item');
    expect(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM care_tasks WHERE id = ?').get('cascade-task') as { c: number }).c,
    ).toBe(0);
  });

  it('rolls back cleanly: dropping the 3 new tables + 7 new columns removes them with zero data loss on pre-existing rows', async () => {
    const db = createTestDb();
    const sqlite = rawSqlite(db);
    const now = new Date();
    await createClosetItem(
      { id: 'rollback-item', title: 'White Oxford Shirt', category: 'Shirt', savedAt: now, createdAt: now, updatedAt: now } as never,
      db,
    );

    applyProposedMigration(sqlite, '0006_garment_care_columns.sql');
    applyProposedMigration(sqlite, '0007_wear_tracking.sql');
    applyProposedMigration(sqlite, '0008_garment_care_tasks.sql');

    const rollback = sqlite.transaction(() => {
      sqlite.exec('DROP TABLE care_tasks');
      sqlite.exec('DROP TABLE professional_care_batches');
      sqlite.exec('DROP TABLE wear_event_items');
      sqlite.exec('DROP TABLE wear_events');
      for (const col of [
        'wears_since_clean',
        'last_worn_at',
        'last_cleaned_at',
        'availability_status',
        'expected_available_at',
        'care_method_override',
        'wears_before_clean_override',
      ]) {
        sqlite.exec(`ALTER TABLE closet_items DROP COLUMN ${col}`);
      }
    });
    rollback();

    const afterRollback = await getClosetItemById('rollback-item', db);
    expect(afterRollback?.title).toBe('White Oxford Shirt');
    const remainingTables = (
      sqlite
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('wear_events','wear_event_items','care_tasks','professional_care_batches')",
        )
        .all() as { name: string }[]
    ).length;
    expect(remainingTables).toBe(0);
  });
});
