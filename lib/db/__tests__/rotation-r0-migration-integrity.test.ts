import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { eq } from 'drizzle-orm';
import { createTestDb } from './test-db';
import { createClosetItem, getClosetItemById } from '../repositories/closet-items.repository';

// ── Why this file exists ─────────────────────────────────────────────────────
// Project Rotation, Packages 1, 3/4 & 5 — real acceptance coverage for the
// garment-care/wear-tracking/availability/batch-lifecycle migration chain
// (0006-0010), now that it has actually landed in lib/db/migrations/
// (previously this file exercised a dry-run copy under docs/refinement/
// rotation-r0-proposed-migrations/ — see ROTATION_MIGRATION_AND_ROLLBACK.md
// for that earlier pass's narrative). `createTestDb()` already migrates a
// fresh in-memory database through the FULL real chain (0000-0010), exactly
// as the on-device migrator does, so most of this file's setup is now
// just "build an old-schema database by hand, then apply the new real
// SQL files on top of it" — the genuine upgrade path a real device goes
// through, not a fresh install. Every Rotation migration (0006-0010) is
// listed in ROTATION_MIGRATION_FILES below, never PRE_ROTATION_MIGRATION_
// FILES — each one depends on an earlier one's tables (0009/0010 both
// touch professional_care_batches, created in 0008), so none may be
// applied out of this order.

const MIGRATIONS_DIR = join(__dirname, '../migrations');
const ROTATION_MIGRATION_FILES = [
  '0006_garment_care_columns.sql',
  '0007_wear_tracking.sql',
  '0008_garment_care_tasks.sql',
  '0009_care_schedule_and_overrides.sql',
  '0010_professional_care_batch_lifecycle.sql',
  '0011_wear_event_source_request_id.sql',
];
const PRE_ROTATION_MIGRATION_FILES = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql') && !ROTATION_MIGRATION_FILES.includes(f))
  .sort();

function applyMigrationFile(sqlite: Database.Database, filename: string) {
  const sql = readFileSync(join(MIGRATIONS_DIR, filename), 'utf8');
  const statements = sql
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean);
  const run = sqlite.transaction(() => {
    for (const stmt of statements) sqlite.exec(stmt);
  });
  run();
}

/** A fresh in-memory DB with ONLY the pre-Rotation migrations (0000-0005) applied by hand, via the REAL shipped SQL files — i.e. "a device on build 11, about to receive the Rotation update." */
function createPreRotationSqlite(): Database.Database {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  for (const file of PRE_ROTATION_MIGRATION_FILES) applyMigrationFile(sqlite, file);
  return sqlite;
}

describe('Rotation Package 1 — migrations 0006-0008 (the real, shipped files) apply cleanly on top of the pre-Rotation chain', () => {
  it('adds the 7 garment-care columns, the wear-tracking tables, and the care tables without error', () => {
    const sqlite = createPreRotationSqlite();

    for (const file of ROTATION_MIGRATION_FILES) applyMigrationFile(sqlite, file);

    const tableNames = (sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(
      (r) => r.name,
    );
    expect(tableNames).toEqual(
      expect.arrayContaining(['wear_events', 'wear_event_items', 'care_tasks', 'professional_care_batches', 'care_batch_membership_events']),
    );

    const closetItemColumns = (sqlite.prepare('PRAGMA table_info(closet_items)').all() as { name: string }[]).map((c) => c.name);
    expect(closetItemColumns).toEqual(
      expect.arrayContaining([
        'wears_since_clean',
        'last_worn_at',
        'last_cleaned_at',
        'availability_status',
        'expected_available_at',
        'care_method_override',
        'wears_before_clean_override',
        'manual_availability_override', // Package 3/4, migration 0009
      ]),
    );

    const batchColumns = (sqlite.prepare('PRAGMA table_info(professional_care_batches)').all() as { name: string }[]).map((c) => c.name);
    expect(batchColumns).toEqual(expect.arrayContaining(['expected_return_time', 'return_confirmed', 'handed_off_at']));

    // Package 6, Workstream D, migration 0011 — the stale-vs-current
    // outfit-identity column wear-event-identity regression fix depends on.
    const wearEventColumns = (sqlite.prepare('PRAGMA table_info(wear_events)').all() as { name: string }[]).map((c) => c.name);
    expect(wearEventColumns).toContain('source_request_id');
  });

  it('preserves a pre-existing closet_items row exactly across the forward migration', () => {
    const sqlite = createPreRotationSqlite();
    const now = Date.now();
    sqlite
      .prepare(
        `INSERT INTO closet_items (id, title, brand, size, category, sketch_status, times_anchored, match_count, saved_at, created_at, updated_at) VALUES (?, ?, '', '', ?, 'failed', 0, 0, ?, ?, ?)`,
      )
      .run('migration-check-item', 'Navy Blazer', 'Blazer', now, now, now);

    for (const file of ROTATION_MIGRATION_FILES) applyMigrationFile(sqlite, file);

    const row = sqlite.prepare('SELECT * FROM closet_items WHERE id = ?').get('migration-check-item') as Record<string, unknown>;
    expect(row.title).toBe('Navy Blazer');
    expect(row.id).toBe('migration-check-item');
    // The new columns exist and default to their documented unknown/empty state on a pre-existing row — never backfilled with invented data.
    expect(row.wears_since_clean).toBe(0);
    expect(row.last_worn_at).toBeNull();
    expect(row.availability_status).toBeNull();
  });

  it('enforces the documented FK cascade/set-null shapes (care_tasks cascades with its garment; wear_event_items cascades with its event)', () => {
    const sqlite = createPreRotationSqlite();
    const now = Date.now();
    sqlite
      .prepare(
        `INSERT INTO closet_items (id, title, brand, size, category, sketch_status, times_anchored, match_count, saved_at, created_at, updated_at) VALUES (?, ?, '', '', ?, 'failed', 0, 0, ?, ?, ?)`,
      )
      .run('cascade-item', 'Grey Trousers', 'Trousers', now, now, now);

    for (const file of ROTATION_MIGRATION_FILES) applyMigrationFile(sqlite, file);

    sqlite
      .prepare(`INSERT INTO wear_events (id, worn_date, source_type, outfit_label, was_modified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run('cascade-event', '2026-12-20', 'ad-hoc', 'Grey Trousers Look', 0, now, now);
    sqlite
      .prepare(`INSERT INTO wear_event_items (id, wear_event_id, closet_item_id, item_label_snapshot, was_planned, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run('cascade-wei', 'cascade-event', 'cascade-item', 'Grey Trousers', 0, now);
    sqlite
      .prepare(`INSERT INTO care_tasks (id, closet_item_id, task_type, status, resets_wear_counter, queued_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run('cascade-task', 'cascade-item', 'home-laundry', 'queued', 1, now, now, now);

    sqlite.prepare('DELETE FROM wear_events WHERE id = ?').run('cascade-event');
    expect((sqlite.prepare('SELECT COUNT(*) AS c FROM wear_event_items WHERE id = ?').get('cascade-wei') as { c: number }).c).toBe(0);

    sqlite.prepare('DELETE FROM closet_items WHERE id = ?').run('cascade-item');
    expect((sqlite.prepare('SELECT COUNT(*) AS c FROM care_tasks WHERE id = ?').get('cascade-task') as { c: number }).c).toBe(0);
  });

  it('rolls back cleanly: dropping the 3 new tables + 7 new columns removes them with zero data loss on pre-existing rows (nice-to-have — the recommended production rollback is non-destructive, see ROTATION_MIGRATION_AND_ROLLBACK.md)', () => {
    const sqlite = createPreRotationSqlite();
    const now = Date.now();
    sqlite
      .prepare(
        `INSERT INTO closet_items (id, title, brand, size, category, sketch_status, times_anchored, match_count, saved_at, created_at, updated_at) VALUES (?, ?, '', '', ?, 'failed', 0, 0, ?, ?, ?)`,
      )
      .run('rollback-item', 'White Oxford Shirt', 'Shirt', now, now, now);

    for (const file of ROTATION_MIGRATION_FILES) applyMigrationFile(sqlite, file);

    const rollback = sqlite.transaction(() => {
      sqlite.exec('DROP TABLE care_batch_membership_events');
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
        'manual_availability_override', // Package 3/4, migration 0009
      ]) {
        sqlite.exec(`ALTER TABLE closet_items DROP COLUMN ${col}`);
      }
    });
    rollback();

    const row = sqlite.prepare('SELECT title FROM closet_items WHERE id = ?').get('rollback-item') as { title: string };
    expect(row.title).toBe('White Oxford Shirt');
    const remainingTables = (
      sqlite
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('wear_events','wear_event_items','care_tasks','professional_care_batches','care_batch_membership_events')",
        )
        .all() as { name: string }[]
    ).length;
    expect(remainingTables).toBe(0);
  });
});

describe('Rotation Package 1 — the real on-device migrator (drizzle migrate()) picks up 0006-0008 correctly', () => {
  it('createTestDb() (full 0000-0008 chain via the real migrator) exposes the new tables/columns and existing repositories still work', async () => {
    const db = createTestDb();
    const now = new Date();
    const created = await createClosetItem(
      { id: 'full-chain-item', title: 'Camel Overcoat', category: 'Outerwear', savedAt: now, createdAt: now, updatedAt: now } as never,
      db,
    );
    expect(created.title).toBe('Camel Overcoat');
    // Projection columns read back through the real drizzle schema with their documented unknown-state defaults.
    expect(created.wearsSinceClean).toBe(0);
    expect(created.availabilityStatus).toBeNull();

    const reread = await getClosetItemById('full-chain-item', db);
    expect(reread?.id).toBe('full-chain-item');
  });
});

describe('Rotation Package 1 — forward compatibility (a pre-Rotation build must still be able to open a migrated database)', () => {
  // Mimics build 11's closet_items schema definition — the columns a
  // pre-Rotation binary's bundled JS actually knows about. Pointed at
  // the SAME physical table, now carrying the 7 Rotation columns it has
  // never heard of. This is the concrete mechanism behind "an older
  // binary simply never reads the new columns" (ROTATION_MIGRATION_AND_
  // ROLLBACK.md's recommended, non-destructive rollback property):
  // drizzle's `.select()` only ever asks for the columns a table
  // definition declares, so extra real columns on the underlying table
  // are invisible to it rather than an error.
  const preRotationClosetItems = sqliteTable('closet_items', {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    category: text('category').notNull(),
  });

  it('a pre-Rotation table definition reads a post-migration database without error and without seeing the new columns', () => {
    const sqlite = createPreRotationSqlite();
    for (const file of ROTATION_MIGRATION_FILES) applyMigrationFile(sqlite, file);
    const now = Date.now();
    sqlite
      .prepare(
        `INSERT INTO closet_items (id, title, brand, size, category, sketch_status, times_anchored, match_count, saved_at, created_at, updated_at, wears_since_clean) VALUES (?, ?, '', '', ?, 'failed', 0, 0, ?, ?, ?, 3)`,
      )
      .run('forward-compat-item', 'Navy Suit', 'Suit', now, now, now);

    const oldDb = drizzle(sqlite, { schema: { closetItems: preRotationClosetItems } });
    const rows = oldDb.select().from(preRotationClosetItems).where(eq(preRotationClosetItems.id, 'forward-compat-item')).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({ id: 'forward-compat-item', title: 'Navy Suit', category: 'Suit' });
    expect(Object.keys(rows[0]!)).not.toContain('wears_since_clean');
  });
});
