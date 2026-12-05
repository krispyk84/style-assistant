// Self-hosting migration -- backfill SavedOutfitSync/WeekPlanSync from the
// OLD direct-Supabase saved_outfits/week_plan tables.
//
// Why this is needed: saved_outfits/week_plan live in the SUPABASE CLOUD
// PROJECT's own Postgres database (reached only via supabase-js/PostgREST
// from the frontend -- see supabase/migrations/20260907000000_...sql's own
// header comment), which is a GENUINELY SEPARATE database from the
// backend's Prisma-managed Postgres (on Render, in production). The two
// have never shared a connection string or a migration path. When the app
// was moved onto the new outfit-history-sync backend module (Prisma models
// SavedOutfitSync/WeekPlanSync, backend/prisma/migrations/20261201000000_...),
// that migration only CREATEd empty tables -- nothing ever copied the old
// Supabase-hosted rows into them, because no connection between the two
// databases existed for any script to do so automatically. This script is
// that one-time copy.
//
// IMPORTANT: self-hosting/migration/01-migrate-database-and-auth.md's step 3
// ("dump and restore the Prisma-managed public schema") must be run against
// the backend's ACTUAL Postgres source (Render's style_assistant_db in
// production) -- NOT the Supabase Cloud project's database. Confirm this
// was done correctly (see that doc's corrected step 3) before relying on
// this script alone; this script only backfills the two legacy tables, not
// the rest of the Prisma schema.
//
// Safe to re-run: existing target rows are never overwritten, only missing
// ones are inserted (dedupe by id for saved_outfits, by (user_id, day_key)
// for week_plan). Read-only against the source -- nothing here deletes or
// modifies Supabase Cloud's data. The app has not written to
// saved_outfits/week_plan since the self-hosting cutover (that write path
// was removed from the client), so the source is effectively frozen and
// safe to read from at any time before Supabase Cloud is decommissioned.
//
// Usage (from backend/):
//   SOURCE_SUPABASE_DATABASE_URL=postgresql://...  (Supabase Cloud project's
//     direct connection string, Dashboard -> Project Settings -> Database ->
//     Connection string -> "URI", non-pooled / port 5432)
//   DATABASE_URL=postgresql://...  (the target -- same DB the backend's
//     Prisma client already points at)
//   npx tsx scripts/backfill-saved-outfit-week-plan-sync.ts [--dry-run]

import { PrismaClient } from '@prisma/client';
import { prisma as target } from '../src/db/prisma.js';

const SOURCE_URL = process.env.SOURCE_SUPABASE_DATABASE_URL;
const DRY_RUN = process.argv.includes('--dry-run');

if (!SOURCE_URL) {
  console.error('Usage: SOURCE_SUPABASE_DATABASE_URL=... DATABASE_URL=... npx tsx scripts/backfill-saved-outfit-week-plan-sync.ts [--dry-run]');
  process.exit(1);
}

const source = new PrismaClient({ datasources: { db: { url: SOURCE_URL } } });

type SourceSavedOutfitRow = {
  id: string;
  user_id: string;
  request_id: string;
  saved_at: Date;
  input: unknown;
  recommendation: unknown;
  sync_version: number;
  deleted_at: Date | null;
};

type SourceWeekPlanRow = {
  user_id: string;
  day_key: string;
  day_label: string;
  request_id: string;
  assigned_at: Date;
  input: unknown;
  recommendation: unknown;
  sync_version: number;
  deleted_at: Date | null;
};

async function backfillSavedOutfits() {
  const rows = await source.$queryRaw<SourceSavedOutfitRow[]>`
    SELECT id, user_id, request_id, saved_at, input, recommendation, sync_version, deleted_at
    FROM public.saved_outfits
    ORDER BY id ASC`;
  console.log(`saved_outfits: ${rows.length} rows in source`);

  let inserted = 0;
  let skipped = 0;
  for (const row of rows) {
    const existing = await target.savedOutfitSync.findUnique({ where: { id: row.id }, select: { id: true } });
    if (existing) {
      skipped += 1;
      continue;
    }
    if (DRY_RUN) {
      console.log(`  [dry-run] would insert saved_outfits id=${row.id} user=${row.user_id} requestId=${row.request_id}`);
      inserted += 1;
      continue;
    }
    await target.savedOutfitSync.create({
      data: {
        id: row.id,
        supabaseUserId: row.user_id,
        requestId: row.request_id,
        savedAt: row.saved_at,
        input: row.input as object,
        recommendation: row.recommendation as object,
        syncVersion: row.sync_version,
        deletedAt: row.deleted_at,
      },
    });
    inserted += 1;
  }
  console.log(`saved_outfits: ${inserted} inserted, ${skipped} already present\n`);
}

async function backfillWeekPlan() {
  const rows = await source.$queryRaw<SourceWeekPlanRow[]>`
    SELECT user_id, day_key, day_label, request_id, assigned_at, input, recommendation, sync_version, deleted_at
    FROM public.week_plan
    ORDER BY user_id ASC, day_key ASC`;
  console.log(`week_plan: ${rows.length} rows in source`);

  let inserted = 0;
  let skipped = 0;
  for (const row of rows) {
    const existing = await target.weekPlanSync.findUnique({
      where: { supabaseUserId_dayKey: { supabaseUserId: row.user_id, dayKey: row.day_key } },
      select: { id: true },
    });
    if (existing) {
      skipped += 1;
      continue;
    }
    if (DRY_RUN) {
      console.log(`  [dry-run] would insert week_plan user=${row.user_id} dayKey=${row.day_key} requestId=${row.request_id}`);
      inserted += 1;
      continue;
    }
    await target.weekPlanSync.create({
      data: {
        supabaseUserId: row.user_id,
        dayKey: row.day_key,
        dayLabel: row.day_label,
        requestId: row.request_id,
        assignedAt: row.assigned_at,
        input: row.input as object,
        recommendation: row.recommendation as object,
        syncVersion: row.sync_version,
        deletedAt: row.deleted_at,
      },
    });
    inserted += 1;
  }
  console.log(`week_plan: ${inserted} inserted, ${skipped} already present\n`);
}

async function main() {
  console.log(`${DRY_RUN ? '[DRY RUN] ' : ''}Backfilling SavedOutfitSync/WeekPlanSync from Supabase Cloud's legacy tables...\n`);
  await backfillSavedOutfits();
  await backfillWeekPlan();
  console.log('Done. Re-run backend/scripts/verify-saved-sketch-availability.ts to re-check sketch availability against the full backfilled set.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await source.$disconnect();
    await target.$disconnect();
  });
