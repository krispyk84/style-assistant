# Project Rotation Package 7F — Migration & Older-Application Compatibility

**This is real evidence, not a mimic.** Every prior pass in this incident (Packages
1, 3/4) verified the Rotation migration chain against either a fresh in-memory
database or a hand-written minimal schema meant to approximate build 11's
`closet_items` shape. The authorization for Package 7F explicitly said that
was not sufficient evidence. This pass instead used:

- The **real database**: a disposable copy of
  `~/vesture-incident-2026-12-14/vesture-db-backup-2026-12-14-2004.db` — a
  real, previously byte-verified production-representative backup from this
  incident (294 real closet items, 68 real saved outfits). The original file
  was hash-verified identical before AND after this pass (SHA-256
  `5953562e...` both times) — it was never opened for write, only copied.
- The **real migrator**: `drizzle-orm/better-sqlite3/migrator`'s `migrate()`
  — the same function `drizzle-orm/expo-sqlite/migrator`'s `useMigrations()`
  (the real on-device hook, mounted in `app/_layout.tsx`) calls under the
  hood, just bound to `better-sqlite3` instead of the native `expo-sqlite`
  module (which can't run under Node) — same `createTestDb()` precedent
  already established in `lib/db/__tests__/test-db.ts`.
- **Build 11's own real code**: `integration-worktree`'s (confirmed earlier
  in this incident to be build 11's exact source, `da7ad80e`) own
  `lib/db/schema.ts` and `lib/db/migrations/` (0000-0005 only — it predates
  Rotation entirely), copied read-only into a scratch location and run
  against the migrated database, never a hand-written approximation of its
  schema.

## Method

1. Snapshot the real backup (table list, row counts, sample rows) before
   touching it.
2. Apply the real `0006`-`0011` migration chain via the real migrator.
3. Verify every pre-existing table/row is untouched, new columns default
   correctly, `PRAGMA integrity_check` and `PRAGMA foreign_key_check` are
   clean.
4. Run the real migrator a second time against the same file (migrator-level
   idempotency).
5. Open the now-migrated file with build 11's own schema binding and run
   build 11's own `migrate()` call against it, then a representative read and
   write through build 11's own `closetItems` table binding.

## Results — exact, from the actual run

- **Before**: 31 tables, 294 `closet_items`, 68 `saved_outfits`, 0
  `wardrobe_collections`/`wardrobe_collection_memberships` (this particular
  backup predates the Wardrobes feature having any collections created), 0
  `week_plan_items`. No Rotation tables present.
- **Forward migration**: all 5 new tables (`wear_events`, `wear_event_items`,
  `care_tasks`, `professional_care_batches`, `care_batch_membership_events`)
  and all 8 new `closet_items` columns present afterward. Zero errors.
- **Data preservation**: `closet_items` row count unchanged (294 → 294);
  sampled rows' core fields — including `uploaded_image_path` and
  `sketch_image_path`, the real image-reference columns — byte-identical
  before and after; `saved_outfits` count unchanged (68 → 68).
- **Unknown-state defaults**: every sampled pre-existing row reads
  `wears_since_clean = 0`, `availability_status = null`,
  `manual_availability_override = null` — nothing backfilled.
- **Integrity**: `PRAGMA integrity_check` → `ok`. `PRAGMA foreign_key_check`
  → 0 violations.
- **Idempotency**: a second `migrate()` call against the same file produced
  no error and no row-count change — safe to run more than once.
- **Build 11 compatibility — the actual question this phase exists to
  answer**: build 11's own `migrate()` call against the schema-12 database
  produced **zero errors** — it correctly recognized all 6 of its own known
  migrations as already applied (via drizzle's migration-tracking table,
  matched by content hash) and performed no action, rather than erroring or
  attempting to re-run anything. A representative **read** through build
  11's own `closetItems` schema binding succeeded and returned an object
  exposing **none** of the 8 new Rotation columns — build 11 simply never
  selects what it doesn't know about, exactly as the non-destructive
  rollback strategy depends on. A representative **write** (updating a real
  item's title) through build 11's own binding succeeded, and the two new
  columns checked (`availability_status`, `wears_since_clean`) were
  confirmed **unchanged** by that write — build 11 cannot see or clobber
  Rotation's own data even while actively writing to the same row.

## Conclusion

**Build 11 is compatible with a database that has been through the full
Rotation migration.** This is now mechanically proven against real
production-representative data and build 11's real code — not inferred from
"the migration is additive" alone, and not demonstrated only against a
synthetic schema. The recommended rollback strategy (§ below) is confirmed
safe.

## Rollback strategy and its limitations

- **Recommended, confirmed-safe path**: if Rotation ever needs to be rolled
  back, reinstall build 11 (or any pre-Rotation binary) pointed at the SAME,
  already-migrated database file. This pass proves concretely that this
  works — no schema change, no data loss, no error.
- **What this does NOT do**: restoring a PRE-migration backup instead of
  rolling back the binary would **lose every wear/care record created after
  the migration ran** — that data only exists in the post-migration schema.
  This is explicitly a real data-loss operation, not a neutral "undo" — do
  not present it as one.
- **Destructive `DROP COLUMN` rollback was deliberately NOT tested against
  this real backup or any copy of it**, per the authorization's own
  instruction — that destructive path is already covered, and remains
  covered, only by the disposable in-memory `better-sqlite3` fixture in
  `lib/db/__tests__/rotation-r0-migration-integrity.test.ts` (Packages 1/3's
  precedent). It is not the recommended production rollback path regardless.
- **What this phase did not and cannot close**: this was a code/data-level
  check (better-sqlite3 standing in for expo-sqlite's identical SQL engine
  behavior), not a real device/simulator boot of build 11 against this
  exact migrated file. That remains part of Package 7's own broader
  device-dependent verification gap (see the consolidated Package 7 report).

## Verification methodology note

The actual check was run as a throwaway script (never committed — it
referenced absolute paths to a sibling worktree and `/tmp`, which don't
belong in this repository) rather than a permanent test file, since it
exists to verify a real file from this specific incident, not as ongoing
repository regression coverage. The permanent, repository-native coverage
for the migration chain itself continues to live in
`lib/db/__tests__/rotation-r0-migration-integrity.test.ts`, confirmed still
green in this pass (unchanged).
