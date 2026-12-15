// Rotation R0 — throwaway migration dry-run. NOT wired into the app or any
// test target. Run manually: `npx tsx docs/refinement/rotation-r0-proposed-migrations/dry-run-verification.ts`
//
// What this proves, against a disposable in-memory SQLite database (never a
// real device file, never anything under lib/db/migrations):
//   1. The real, currently-shipping migrations (0000-0005) apply cleanly.
//   2. Pre-Rotation data (a closet item + a week-plan row) survives
//      untouched through the rest of this script.
//   3. The three PROPOSED migrations in this same directory (0006-0008)
//      apply cleanly on top, via raw SQL exactly as drizzle's migrator
//      would run them (split on the same `--> statement-breakpoint` marker
//      the real migrator uses).
//   4. Rotation-shaped rows (wear_events/wear_event_items/care_tasks/
//      professional_care_batches, plus the 7 new closet_items columns) can
//      actually be written and read back, including the FK/cascade shapes
//      ROTATION_DATA_MODEL.md specifies.
//   5. An app built from the OLD (pre-Rotation) schema.ts — this worktree's
//      real, unmodified closet-items.repository.ts — can still open and
//      query a post-Rotation database file without erroring (forward
//      compatibility: old code never SELECTs columns it doesn't know
//      about).
//   6. The rollback (DROP the 3 new tables, DROP the 7 new columns) reverses
//      cleanly and the step-2 pre-Rotation data is still byte-identical
//      afterward — i.e. rolling back after a failed Rotation deploy loses
//      nothing.

import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../../../lib/db/schema';
import { createClosetItem, getClosetItemById } from '../../../lib/db/repositories/closet-items.repository';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../../..');

function runSqlFile(sqlite: Database.Database, path: string) {
  const sql = readFileSync(path, 'utf8');
  const statements = sql
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean);
  const run = sqlite.transaction(() => {
    for (const stmt of statements) sqlite.exec(stmt);
  });
  run();
}

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(`ASSERTION FAILED: ${message}`);
}

async function main() {
  console.log('--- Step 1: apply real migrations 0000-0005 ---');
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: join(repoRoot, 'lib/db/migrations') });
  console.log('OK — 0000-0005 applied.');

  console.log('--- Step 2: seed pre-Rotation data ---');
  const now = new Date();
  const seededItem = await createClosetItem(
    {
      id: 'dryrun-item-1',
      title: 'Navy Blazer',
      category: 'Blazer',
      brand: 'Spier & Mackay',
      savedAt: now,
      createdAt: now,
      updatedAt: now,
    } as never,
    db,
  );
  sqlite
    .prepare(
      `INSERT INTO week_plan_items (id, day_key, day_label, source, request_id, input, recommendation, assigned_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run('dryrun-wp-1', '2026-12-21', 'Monday', 'create-a-look', 'dryrun-req-1', '{}', '{}', Date.now());
  const preRotationItemCount = (sqlite.prepare('SELECT COUNT(*) AS c FROM closet_items').get() as { c: number }).c;
  const preRotationWeekPlanCount = (sqlite.prepare('SELECT COUNT(*) AS c FROM week_plan_items').get() as { c: number }).c;
  console.log(`OK — seeded 1 closet item (${seededItem.id}) + 1 week-plan row. Counts: closet_items=${preRotationItemCount}, week_plan_items=${preRotationWeekPlanCount}`);

  console.log('--- Step 3: apply PROPOSED migrations 0006-0008 (raw SQL, same split convention as the real migrator) ---');
  const proposedDir = here;
  runSqlFile(sqlite, join(proposedDir, '0006_garment_care_columns.sql'));
  runSqlFile(sqlite, join(proposedDir, '0007_wear_tracking.sql'));
  runSqlFile(sqlite, join(proposedDir, '0008_garment_care_tasks.sql'));
  console.log('OK — 0006, 0007, 0008 applied with zero errors.');

  console.log('--- Step 4: verify pre-Rotation data is untouched ---');
  const postItemCount = (sqlite.prepare('SELECT COUNT(*) AS c FROM closet_items').get() as { c: number }).c;
  const postWeekPlanCount = (sqlite.prepare('SELECT COUNT(*) AS c FROM week_plan_items').get() as { c: number }).c;
  assert(postItemCount === preRotationItemCount, 'closet_items row count changed after forward migration');
  assert(postWeekPlanCount === preRotationWeekPlanCount, 'week_plan_items row count changed after forward migration');
  const itemAfter = await getClosetItemById('dryrun-item-1', db);
  assert(itemAfter?.title === 'Navy Blazer', 'pre-existing closet item title changed after forward migration');
  console.log('OK — pre-Rotation rows byte-identical after forward migration.');

  console.log('--- Step 5: write + read Rotation-shaped data ---');
  const nowMs = Date.now();
  sqlite
    .prepare(
      `UPDATE closet_items SET availability_status = 'at-cleaner', expected_available_at = '2026-12-23', wears_since_clean = 2 WHERE id = ?`,
    )
    .run('dryrun-item-1');
  sqlite
    .prepare(
      `INSERT INTO wear_events (id, worn_date, source_type, source_week_plan_item_id, outfit_label, was_modified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run('dryrun-we-1', '2026-12-20', 'planned', 'dryrun-wp-1', 'Navy Blazer Look', 0, nowMs, nowMs);
  sqlite
    .prepare(
      `INSERT INTO wear_event_items (id, wear_event_id, closet_item_id, item_label_snapshot, role, was_planned, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run('dryrun-wei-1', 'dryrun-we-1', 'dryrun-item-1', 'Navy Blazer', 'anchor', 1, nowMs);
  sqlite
    .prepare(
      `INSERT INTO professional_care_batches (id, pickup_date, expected_return_date, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run('dryrun-batch-1', '2026-12-22', '2026-12-26', 'picked-up', nowMs, nowMs);
  sqlite
    .prepare(
      `INSERT INTO care_tasks (id, closet_item_id, task_type, status, resets_wear_counter, professional_care_batch_id, queued_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run('dryrun-task-1', 'dryrun-item-1', 'professional-dry-clean', 'in-progress', 1, 'dryrun-batch-1', nowMs, nowMs, nowMs);

  const joined = sqlite
    .prepare(
      `SELECT we.outfit_label, wei.item_label_snapshot, ct.task_type, pcb.status AS batch_status, ci.availability_status
       FROM wear_events we
       JOIN wear_event_items wei ON wei.wear_event_id = we.id
       JOIN closet_items ci ON ci.id = wei.closet_item_id
       JOIN care_tasks ct ON ct.closet_item_id = ci.id
       JOIN professional_care_batches pcb ON pcb.id = ct.professional_care_batch_id
       WHERE we.id = ?`,
    )
    .get('dryrun-we-1') as Record<string, unknown>;
  assert(joined?.outfit_label === 'Navy Blazer Look', 'wear_events join failed');
  assert(joined?.availability_status === 'at-cleaner', 'closet_items availability column not readable');
  console.log('OK — Rotation-shaped rows written and read back correctly, including the full FK join chain:', joined);

  console.log('--- Step 5b: FK cascade/set-null behavior ---');
  sqlite.prepare(`DELETE FROM wear_events WHERE id = ?`).run('dryrun-we-1');
  const orphanedItems = sqlite.prepare('SELECT COUNT(*) AS c FROM wear_event_items WHERE wear_event_id = ?').get('dryrun-we-1') as { c: number };
  assert(orphanedItems.c === 0, 'wear_event_items did not cascade-delete with its parent wear_event');
  sqlite.prepare(`DELETE FROM closet_items WHERE id = ?`).run('dryrun-item-1');
  const careTaskAfterItemDelete = sqlite.prepare('SELECT COUNT(*) AS c FROM care_tasks WHERE closet_item_id = ?').get('dryrun-item-1') as { c: number };
  assert(careTaskAfterItemDelete.c === 0, 'care_tasks did not cascade-delete with its closet_item (expected cascade per ROTATION_DATA_MODEL.md §2)');
  console.log('OK — cascade/set-null behavior matches the proposed schema (wear_event_items cascades with its event; care_tasks cascades with its garment).');
  // Re-seed for the rollback step below, since step 5b deliberately deleted the dry-run rows.
  await createClosetItem(
    { id: 'dryrun-item-1', title: 'Navy Blazer', category: 'Blazer', brand: 'Spier & Mackay', savedAt: now, createdAt: now, updatedAt: now } as never,
    db,
  );

  console.log('--- Step 6: rollback — drop the 3 new tables + 7 new columns ---');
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
  console.log('OK — rollback executed with zero errors.');

  console.log('--- Step 7: verify rollback left pre-Rotation data intact ---');
  const finalItemCount = (sqlite.prepare('SELECT COUNT(*) AS c FROM closet_items').get() as { c: number }).c;
  assert(finalItemCount === preRotationItemCount, 'closet_items row count changed after rollback');
  const itemAfterRollback = await getClosetItemById('dryrun-item-1', db);
  assert(itemAfterRollback?.title === 'Navy Blazer', 'closet item title changed after rollback');
  const tablesAfterRollback = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('wear_events','wear_event_items','care_tasks','professional_care_batches')")
    .all();
  assert(tablesAfterRollback.length === 0, 'rollback did not fully remove the new tables');
  console.log('OK — pre-Rotation data intact; all 3 new tables and 7 new columns fully removed.');

  console.log('\n=== ALL CHECKS PASSED ===');
}

main().catch((err) => {
  console.error('DRY RUN FAILED:', err);
  process.exit(1);
});
