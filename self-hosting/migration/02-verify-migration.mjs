#!/usr/bin/env node
// Compares row counts between the Supabase Cloud source and the self-hosted
// target after running 01-migrate-database-and-auth.md — a repeatable,
// safe-to-rerun check, not a full content diff (count parity catches a
// dropped table or a failed partial restore; it does not catch row-level
// corruption — that's what ../docs/VALIDATION-CHECKLIST.md's manual
// spot-checks are for). Shells out to `psql` rather than depending on the
// `pg` npm package, so this runs standalone with nothing to `npm install`.
//
// Usage:
//   SOURCE_DATABASE_URL=postgres://... TARGET_DATABASE_URL=postgres://... \
//     node 02-verify-migration.mjs

import { execFileSync } from 'node:child_process';

const sourceUrl = process.env.SOURCE_DATABASE_URL;
const targetUrl = process.env.TARGET_DATABASE_URL;
if (!sourceUrl || !targetUrl) {
  console.error('Usage: SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... node 02-verify-migration.mjs');
  process.exit(1);
}

// public schema: every Prisma model with real user data. Keep this in sync
// with backend/prisma/schema.prisma if a new model is added before the
// cutover — a table missing here just silently isn't checked, not an error.
const PUBLIC_TABLES = [
  'UserProfile', 'OutfitRequest', 'OutfitResult', 'ClosetItem', 'ClosetSketchJob',
  'ClosetOutfitFavourite', 'ClosetOutfitWeekPlanItem', 'SavedOutfitSync', 'WeekPlanSync',
  'TripPlan', 'Fragrance', 'UserFragrance', 'HaircutSession',
];

// auth schema: the tables Supabase/GoTrue's own Auth owns.
const AUTH_TABLES = ['users', 'identities'];

function count(databaseUrl, schema, table) {
  const out = execFileSync('psql', [databaseUrl, '-t', '-A', '-c', `SELECT count(*) FROM "${schema}"."${table}";`], {
    encoding: 'utf8',
  });
  return Number.parseInt(out.trim(), 10);
}

function compare(schema, tables) {
  let anyMismatch = false;
  for (const table of tables) {
    let sourceCount;
    let targetCount;
    try {
      sourceCount = count(sourceUrl, schema, table);
    } catch {
      console.log(`  ${schema}.${table}: SOURCE query failed (table may not exist there) — skipped`);
      continue;
    }
    try {
      targetCount = count(targetUrl, schema, table);
    } catch (error) {
      console.log(`  ${schema}.${table}: source=${sourceCount}  TARGET QUERY FAILED: ${error.message.split('\n')[0]}`);
      anyMismatch = true;
      continue;
    }
    const ok = sourceCount === targetCount;
    if (!ok) anyMismatch = true;
    console.log(`  ${schema}.${table}: source=${sourceCount} target=${targetCount} ${ok ? 'OK' : '*** MISMATCH ***'}`);
  }
  return anyMismatch;
}

console.log('auth schema:');
const authMismatch = compare('auth', AUTH_TABLES);
console.log('\npublic schema:');
const publicMismatch = compare('public', PUBLIC_TABLES);

if (authMismatch || publicMismatch) {
  console.log('\nOne or more tables mismatched — do not proceed to cutover. Investigate before re-running the dump/restore.');
  process.exit(1);
}
console.log('\nAll checked tables match. This is count parity, not a content diff — still run the manual spot-checks in ../docs/VALIDATION-CHECKLIST.md.');
