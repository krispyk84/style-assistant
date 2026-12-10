# Durable local image storage (Phase 3)

Status: built, not wired in. `hooks/use-image-picker.ts` and
`use-uploaded-image.ts` still upload to the backend exactly as before --
nothing about the app's current image behavior has changed. This module
exists so the eventual cutover (paired with Phase 5/6, once the backend
dependency these hooks currently serve is actually being removed) has a
ready, already-reasoned-through implementation to switch to, rather than
designing durable file storage under time pressure at that point.

## Layout

```
lib/images/
  image-paths.ts        Pure path/naming logic -- unit-tested
  local-image-store.ts  The real expo-file-system/expo-image-manipulator
                         wrapper -- NOT unit-tested, see below
  __tests__/
    image-paths.test.ts
```

## Why `local-image-store.ts` has no test file

Confirmed directly (not assumed): importing `expo-file-system` under
vitest fails exactly the same way `expo-sqlite` does in `lib/db/` --
Flow syntax from a transitive `react-native` import defeats vitest's
Rolldown-based transform. This isn't new to this phase: `lib/share-handoff.ts`
and `app/(app)/useClosetExport.ts` already use `expo-file-system` and
already have no test files, for the same reason -- this phase follows
that existing, established codebase convention rather than inventing a
different one.

What IS testable is split out into `image-paths.ts`: extension
normalization, storage-key construction, thumbnail-key construction --
all pure functions with zero native imports. `local-image-store.ts` only
adds the actual file I/O on top (write bytes, generate a thumbnail via
`expo-image-manipulator`, delete, resolve to an absolute URI) -- keep it
that thin if it's ever extended, so the untested surface stays as small
as it can be.

**This module needs on-device or simulator verification before it's ever
wired into a real screen** -- vitest proves the naming/path logic, not
that `File.write()`/`Directory.create()`/`ImageManipulator.manipulateAsync()`
actually behave as documented on a real iPhone.

## Design decisions

- **`Paths.document`, never `Paths.cache`.** Documents persists across
  app restarts and isn't auto-evicted under memory pressure; Caches is,
  at iOS's discretion -- the exact mechanism `lib/share-handoff.ts`'s own
  header comment already documents hitting in production. Also the
  architecturally correct choice: the whole point of Phase 3 is fixing
  the "photo disappears, sketch survives" bug (assessment doc §9), and a
  cache-directory store would just move the bug, not fix it.
- **One category per owning table, not a shared `UploadedImage`-style
  indirection.** `image-paths.ts`'s `ImageCategory` union lines up
  directly with `lib/db/schema.ts`'s tables that have an `*ImagePath`
  column. There is no separate lookup table for images to fall out of
  sync with the row that references them -- see `schema.ts`'s header
  comment, point #2, for the full "this is what the bug actually was"
  writeup.
- **Thumbnails generated at save time, not render time.** Same tradeoff
  the backend already made (sketch generation writes a blob once, not on
  every serve) -- just now via a real file instead of a duplicated DB
  column.
- **No reference counting.** `deleteImage()` has no orphan-detection of
  its own; it trusts the caller to delete the row and its image files in
  the same operation (a repository's `softDeleteX` function should call
  it, once wired in in a later phase). This is deliberately simpler than
  adding reference counting for a problem that doesn't exist once there's
  no second table that can independently reference the same file.
