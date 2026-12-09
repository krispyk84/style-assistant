# Local-first SQLite database (Phase 2)

Status: schema, migrations, client, and the reference repositories are
built and tested. **This is the live store since the Phase 5/6
cutover** -- screens read and write through it (starting with the closet
via `services/closet/local-first-closet-service.ts`), and
`useVestureMigrations` is mounted at the app root (`app/_layout.tsx`)
where it gates first paint. The "nothing here is wired in yet" note that
used to live here went stale at that cutover; the original Phase 2
intent (introduce the database and prove the repository pattern against
a real, migrated SQLite engine before cutting screens over) is done.

## Layout

```
lib/db/
  schema.ts                        Drizzle table definitions (30 tables)
  client.ts                        The real expo-sqlite-backed singleton
  useVestureMigrations.ts          Hook a later phase mounts at the app root
  migrations/                      drizzle-kit generated SQL (do not hand-edit)
  repositories/
    closet-items.repository.ts     Reference implementation -- read this first
    profiles.repository.ts
    saved-outfits.repository.ts
  __tests__/
    test-db.ts                     In-memory better-sqlite3 test harness
    *.repository.test.ts
```

## The repository pattern

Every repository function takes `database: AnyVestureDb` as a **required**
parameter -- never a default, never an import of the real singleton inside
the repository file itself. This is not just a style preference:
`lib/db/client.ts` imports `expo-sqlite`, which pulls in `react-native`,
whose Flow syntax vitest's transform cannot parse. A default-parameter
fallback (`database: AnyVestureDb = db`) does **not** avoid this --
JS/TS evaluates the import that supplies the default the moment the module
loads, whether or not the default is ever used at runtime. The only way to
keep a repository file testable under vitest is for it to never import
`expo-sqlite` even transitively.

Production call sites (a screen's hook, a later migration script) import
`db` from `./client` themselves and pass it to every repository call.
Tests import `createTestDb()` from `__tests__/test-db.ts` instead, which
runs the exact same generated migration SQL against an in-memory
`better-sqlite3` database -- so repository logic is verified against a
real SQLite engine and the real schema, not a hand-rolled approximation.

```ts
// Production (a future Phase 5 hook):
import { db } from '@/lib/db/client';
import { getClosetItems } from '@/lib/db/repositories/closet-items.repository';
const items = await getClosetItems(db);

// Test:
import { createTestDb } from '../__tests__/test-db';
const items = await getClosetItems(createTestDb());
```

## Adding a new domain's repository

Follow `closet-items.repository.ts` exactly:

1. Import only `drizzle-orm` helpers, `AnyVestureDb` (from
   `closet-items.repository.ts` -- it's the shared type, not duplicated
   per file), and the relevant table(s) from `../schema`. Never import
   `../client`.
2. One function per operation (`getX`, `getXById`, `createX`, `updateX`,
   `softDeleteX` where the schema has a `deletedAt` column). Return
   `null` for "not found," never throw for an expected absence.
3. If the row owns an image path column, the delete function's doc
   comment should say explicitly whether the caller is responsible for
   deleting the file too (it almost always is, until Phase 3's
   file-storage layer exists) -- see closet-items.repository.ts's
   `softDeleteClosetItem` for the wording to copy.
4. Write the test file against `createTestDb()`, covering at minimum:
   create+read, the list query's filter/order, and the one invariant
   that would be easy to silently break (e.g. "a soft-deleted row is
   excluded," "a JSON column round-trips exactly").

## Design decisions baked into `schema.ts`

Read the file's own header comment for the full reasoning -- in brief:
no inline image blobs (paths only, via a later Phase 3 file-storage
layer), no `UploadedImage` indirection (the confirmed root cause of the
"photo disappears, sketch survives" bug -- image columns live directly on
the owning row instead), `ClosetOutfitFavourite`/`SavedOutfitSync` and
their week-plan equivalents consolidated into one `savedOutfits`/
`weekPlanItems` table each, no `syncVersion`/CAS columns (this database
is the device's own source of truth, not a cache being reconciled against
a remote one -- see the architecture assessment §7 for how CloudKit would
bring its own conflict model if multi-device sync is added later), and
the five previously-"shared-across-all-users" tables (seasonal trends,
seasonal colors, haircut trends, and their two sketch tables) are now
ordinary per-device caches under the selected Architecture 2 (BYOK,
per-device seasonal-content generation -- see the assessment doc §6).

## Not yet built (left for later phases, not forgotten)

- Repositories for the remaining ~20 tables (trips, fragrances, haircut,
  compatibility/selfie checks, seasonal content, feedback) -- mechanical,
  follow the pattern above.
- `lib/db/migrations` is never regenerated by hand -- run
  `npx drizzle-kit generate` after any `schema.ts` change, and commit the
  new migration file alongside the schema change in the same commit.
- Wiring `useVestureMigrations` into `app/_layout.tsx` and actually
  opening the database on-device (Phase 5, plus whatever manual
  on-device verification that needs -- `vitest` proves the SQL and the
  repository logic, not that `expo-sqlite` itself behaves identically on
  a real iPhone).
