# Existing-data migration (Phase 4)

Status: one reference implementation (`migrate-closet-items.ts`), fully
unit-tested against synthetic data. **Not invoked anywhere, and cannot be
fully verified in this environment** -- see "What this phase cannot
prove" below before treating it as finished.

## What's built

`migrateClosetItems(items, database, { downloadImage, saveImage })`:
reads the app's existing `ClosetItem[]` shape (whatever
`closetService.getItems()` already returns today), downloads each
item's `uploadedImageUrl`/`sketchImageUrl` via an injected `downloadImage`
function, saves the bytes via an injected `saveImage` function (in
production, `lib/images/local-image-store.ts`'s `saveImage`), and inserts
the result into the new local `closetItems` table
(`lib/db/repositories/closet-items.repository.ts`'s `createClosetItem`
shape, called directly here rather than through the repository so a
single insert covers both the row and its two image paths atomically).

- **Idempotent**: an item whose id already exists locally is reported
  `already-present` and left completely untouched -- no re-download, no
  overwrite. Safe to re-run after an interrupted migration (per the
  original migration brief's "interrupted migration recovery"
  requirement) with no special resume logic needed; just run it again.
- **Per-item failure isolation**: one item's download/save failure is
  recorded in that item's outcome and does not abort the rest of the
  batch -- see the test file's "bad-item" case.
- **No images, handled correctly**: a text-only closet entry (no
  `uploadedImageUrl`/`sketchImageUrl`) migrates with null image paths,
  no download attempted at all.

## What this phase cannot prove, and why

This is a genuinely different kind of phase from 1-3. Those built new,
self-contained infrastructure that vitest (against synthetic data, or a
real in-memory SQLite engine) could fully verify on its own. This phase's
actual job -- "move a real account's real wardrobe, with zero data loss"
-- cannot be verified without a real device, a real signed-in account,
and real image URLs to download against. None of those exist in this
environment. What the test suite proves is that the transform/dedupe/
error-handling *logic* is correct against representative synthetic input
-- the same category of verification this session's actual NAS-migration
scripts (`backend/scripts/backfill-*.ts`) received before they were ever
run against real production data, for the same reason.

**Before this is trusted for a real migration**, it needs:
1. A connected device or simulator, a real signed-in account with a
   real wardrobe, and a dry-run mode (mirroring the `--dry-run` convention
   already used throughout `backend/scripts/`) that reports what it would
   do without writing anything.
2. The same verification shape `self-hosting/docs/VALIDATION-CHECKLIST.md`
   used for the NAS data migration: row-count parity (every closet item
   that existed before migrates), and a spot-check that a handful of
   migrated images actually open and show the right photo, not just that
   a path string got written.

## Remaining domains, not yet built

Every other table in `lib/db/schema.ts` needs the equivalent of this
file -- mechanical once the source data's current shape is known (saved
outfits/week plan from `lib/saved-outfits-sync.ts`/`lib/week-plan-sync.ts`,
trips from `services/saved-trips`/`services/trip-plans`, fragrances,
haircut sessions, etc.). Build these alongside whichever domain is being
cut over to local storage in Phase 5, not speculatively ahead of time --
the migration function and the thing that will eventually read from the
new table are natural to design together.
