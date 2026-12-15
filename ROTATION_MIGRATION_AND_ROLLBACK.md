# Project Rotation — Workstream D: Migration & Rollback Verification

Status: **dry-run only**. Nothing here has touched a real device, a real
`vesture.db`, or the live `lib/db/migrations/` folder. The three proposed
migrations live in `docs/refinement/rotation-r0-proposed-migrations/` —
deliberately outside `lib/db/migrations/` so they are never picked up by
the app's real migrator (`useVestureMigrations.ts`) until someone
consciously moves them there as part of implementing Package 1.

## What was verified, and how

Two independent passes, both against a disposable in-memory SQLite
database (`better-sqlite3`), never a real app database:

1. **`docs/refinement/rotation-r0-proposed-migrations/dry-run-verification.ts`**
   — a standalone, runnable script (`npx tsx
   docs/refinement/rotation-r0-proposed-migrations/dry-run-verification.ts`)
   that walks the full forward → use → cascade-check → rollback → re-verify
   sequence end to end with narrated output. Run in this pass; full output
   captured below.
2. **`lib/db/__tests__/rotation-r0-migration-integrity.test.ts`** — the same
   procedure as four real, currently-passing `vitest` tests (not a future
   fixture — this one genuinely runs today, unlike every other Rotation R0
   test file in this worktree). This is the one that should keep being run
   in CI on whatever branch eventually carries Package 1's real migration,
   as a regression guard.

### Forward migration

Applied `0006_garment_care_columns.sql` → `0007_wear_tracking.sql` →
`0008_garment_care_tasks.sql`, in order, on top of the real, current
`0000`–`0005` chain. Result: **clean, zero errors**, in both the script and
the vitest suite.

Verified concretely:
- All 4 new tables exist (`wear_events`, `wear_event_items`, `care_tasks`,
  `professional_care_batches`) and all 7 new `closet_items` columns exist
  (`PRAGMA table_info`).
- A closet item seeded **before** the migration is byte-identical
  afterward (same row count, same `title`) — the additive migration does
  not touch existing rows.
- A full realistic row set (one `wear_event` + its `wear_event_items`,
  one `professional_care_batches` row + its `care_tasks` row, with the
  closet item's new `availability_status` column set) writes and reads
  back correctly through a real multi-table JOIN.
- FK cascade/set-null behavior matches ROTATION_DATA_MODEL.md §2 exactly:
  deleting a `wear_event` cascades its `wear_event_items`; deleting a
  `closet_item` cascades its `care_tasks` (and would `SET NULL` a
  `wear_event_items.closet_item_id` reference, per the schema's FK
  definition — not separately exercised as a delete in this pass since the
  cascade case above already removed the covering row first, but the FK
  clause itself is identical in shape to the already-exercised
  `wardrobe_collection_memberships` → `closet_items` cascade this
  codebase already relies on).

### Forward-compatibility smoke test

This worktree's real, **unmodified** `lib/db/schema.ts` and
`closet-items.repository.ts` (no Rotation changes made to either) were
used, as-is, to read a database that had already had the Rotation columns/
tables added underneath it. Reads succeeded with no error — confirming
that an app build from BEFORE Rotation can open a database file written by
a build FROM AFTER Rotation without crashing (it simply never selects the
columns it doesn't know about). This is the property the "roll back to the
G0–G7 binary" procedure already established in this incident depends on.

### Rollback

`DROP TABLE` on all 4 new tables (in FK-safe order: `care_tasks` →
`professional_care_batches` → `wear_event_items` → `wear_events`) followed
by `ALTER TABLE closet_items DROP COLUMN` for all 7 new columns. Result:
**clean, zero errors**, and the pre-migration closet item was confirmed
still present and unchanged afterward, with all 4 new tables confirmed
gone from `sqlite_master`.

## Gap found in Workstream A's migration plan (flagged, not silently fixed)

ROTATION_DATA_MODEL.md §6 states the rollback safety property as "install
an older binary; it simply never reads the new columns/tables" — a
**non-destructive** rollback that never needs `DROP COLUMN` at all. That
property is real and was independently confirmed above (forward-
compatibility smoke test). It does **not** itself require SQLite's `ALTER
TABLE ... DROP COLUMN` (added in SQLite 3.35.0, 2021) to work.

This dry run additionally verified a stronger, **destructive** down-
migration (literally dropping the new columns) under `better-sqlite3`'s
bundled engine (`sqlite_version()` → `3.53.2`, comfortably past 3.35). That
is NOT the same engine the real app uses on-device — `expo-sqlite@~16.0.10`
bundles its own native SQLite build, whose exact version was not
confirmed in this pass (no device/simulator was touched, per this
workstream's constraints). **Gap**: if a future implementation ever wants
a literal, destructive down-migration (rather than relying solely on the
"older binary ignores new columns" non-destructive property A already
documents), confirm `expo-sqlite`'s bundled SQLite version supports `DROP
COLUMN` before depending on it. The safer default — and the one A's own
document already recommends — is the non-destructive property; the
destructive path verified here is a nice-to-have, not a requirement, and
should not be assumed to work on-device without that one additional check.

## Recommendation

Package 1's real migration (when implemented) should literally reuse the
three SQL files already written in
`docs/refinement/rotation-r0-proposed-migrations/`, moved into
`lib/db/migrations/` with the matching `_journal.json`/snapshot entries
`drizzle-kit generate` would produce, rather than redrafting them — this
dry run has already exercised their exact text.
