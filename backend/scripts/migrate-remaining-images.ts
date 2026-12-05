// Self-hosting migration — remaining image fields.
//
// Companion to migrate-images-to-local-disk.ts, which covers the 11
// `/media/`-shaped URL fields. Three fields were NOT covered by that script
// and are handled here:
//
//   1. ClosetItem.uploadedImageUrl — 97 rows pointing at the public
//      Cloudflare R2 bucket (https://pub-....r2.dev/anchor-item/...).
//      No DB blob exists for this field; bytes come from an HTTP fetch.
//   2. UploadedImage.publicUrl — 392 rows on the same R2 bucket +
//      368 rows on Render (both style-assistant-7lli and
//      style-assistant.onrender.com, /media/<storageKey>). This model DOES
//      have an imageData blob column, so blob-first applies (same priority
//      order as migrate-images-to-local-disk.ts); Render files may already
//      be gone from the ephemeral disk, in which case the row is reported
//      as unrecoverable rather than crashing the run.
//   3. SavedTrip.days — a Json column (TripOutfitDay[]) whose day objects
//      embed sketch URLs (Render /media/closet-sketch/...). The JSON is
//      walked recursively, every old-base URL is migrated, and the updated
//      JSON is written back only for URLs whose local file was written and
//      verified; URLs that fail stay pointing at the old base and are
//      reported.
//
// Why a separate script instead of extending the original: the original
// matches on a single OLD_BASE_URL + `/media/` prefix. The R2 URLs have
// no `/media/` prefix (the path IS the storage key), and these three
// fields need per-row blob handling plus a JSON walk — cleaner as its own
// script that reuses the same conventions (NEW_BASE_URL, LOCAL_DIR,
// DATABASE_URL, --dry-run).
//
// Memory safety (the lesson from the first migration, which died with a
// Node OOM at a 192 MB heap): rows are enumerated with cursor pagination
// selecting only id + URL (+ storageKey) — blobs are NEVER selected in
// bulk. For UploadedImage the imageData blob is fetched one row at a time
// via findUnique, used, and released. A shared dedupe map (keyed by
// storage key) means a file referenced by several rows is fetched and
// written once.
//
// File reuse: if the target file already exists locally with size > 0
// (e.g. the first migration already placed the same closet-sketch file),
// it is reused instead of re-downloaded. When the source is still
// reachable its byte length is compared against the local size; when the
// source is gone the local copy is trusted (storage keys are
// <category>/<uuid>.<ext>, so a collision is not a realistic concern).
// A DB URL is NEVER rewritten unless its local file exists and was
// verified (size matches the fetched bytes, or a pre-existing non-empty
// file was confirmed).
//
// The R2 bucket is public; a plain HTTP GET fetches the files. The script
// pre-checks R2 reachability at startup (one HEAD against the first R2
// candidate) and reports it, but continues regardless — per-row failures
// carry the reason.
//
// Usage (from backend/, or inside the NAS API container where
// DATABASE_URL is already in the environment — see the run commands in
// self-hosting/docs/HANDOFF.md §6):
//   NEW_BASE_URL=https://api.hamasni.ca \
//   [R2_BASE_URL=https://pub-....r2.dev] \
//   [RENDER_BASE_URLS=https://style-assistant-7lli.onrender.com,https://style-assistant.onrender.com] \
//   [LOCAL_DIR=/app/uploads] \
//   DATABASE_URL=postgresql://... \
//   npx tsx scripts/migrate-remaining-images.ts [--dry-run]
//
// --dry-run reports what WOULD change (counts, per-row source and size,
// which URLs would be rewritten) without writing any file or touching the
// database. HTTP sources are checked with HEAD (Content-Length) instead
// of a full GET, and blob sizes are read with octet_length, so a dry run
// neither downloads the images nor loads any blob into memory.

import path from 'node:path';
import { promises as fsPromises } from 'node:fs';

import { prisma } from '../src/db/prisma.js';
import type { Prisma } from '@prisma/client';

const NEW_BASE_URL = process.env.NEW_BASE_URL;
const LOCAL_DIR = process.env.LOCAL_DIR ?? '/app/uploads';
const R2_BASE_URL = (process.env.R2_BASE_URL ?? 'https://pub-dd839dc4d66249b08e36fa8308e72492.r2.dev').replace(/\/$/, '');
const RENDER_BASE_URLS = (process.env.RENDER_BASE_URLS ??
  'https://style-assistant-7lli.onrender.com,https://style-assistant.onrender.com')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);
const DRY_RUN = process.argv.includes('--dry-run');

if (!NEW_BASE_URL) {
  console.error('Usage: NEW_BASE_URL=... [R2_BASE_URL=...] [RENDER_BASE_URLS=...] [LOCAL_DIR=/app/uploads] DATABASE_URL=... npx tsx scripts/migrate-remaining-images.ts [--dry-run]');
  process.exit(1);
}

// A source is one of the old locations a stored URL can point at. For R2
// the URL path IS the storage key; for Render it is /media/<storageKey>.
type OldSource = { kind: 'r2' | 'render'; base: string };

const OLD_SOURCES: OldSource[] = [
  { kind: 'r2', base: R2_BASE_URL },
  ...RENDER_BASE_URLS.map((base): OldSource => ({ kind: 'render', base })),
];

function resolveOldUrl(url: string): { source: OldSource; storageKey: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  for (const source of OLD_SOURCES) {
    if (!url.startsWith(source.base)) continue;
    const rawPath = decodeURIComponent(parsed.pathname).replace(/^\//, '');
    if (source.kind === 'r2') {
      if (!rawPath) return null;
      return { source, storageKey: rawPath };
    }
    // render: /media/<storageKey>
    if (!rawPath.startsWith('media/')) return null;
    const storageKey = rawPath.slice('media/'.length);
    if (!storageKey) return null;
    return { source, storageKey };
  }
  return null;
}

const FETCH_TIMEOUT_MS = 60_000;
const HEAD_TIMEOUT_MS = 15_000;

async function fetchHttpBytes(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

/** HEAD check used by --dry-run: confirms reachability + size without downloading. */
async function headHttp(url: string): Promise<{ ok: boolean; bytes: number | null }> {
  try {
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(HEAD_TIMEOUT_MS) });
    if (!res.ok) return { ok: false, bytes: null };
    const len = res.headers.get('content-length');
    return { ok: true, bytes: len ? Number(len) : null };
  } catch {
    return { ok: false, bytes: null };
  }
}

// Outcome of migrating one URL, cached in the dedupe map by storage key.
type UrlOutcome =
  | { status: 'migrated'; newUrl: string; bytes: number; via: 'blob' | 'http' | 'local' }
  | { status: 'failed'; reason: string };

const dedupe = new Map<string, UrlOutcome>();

async function fileExistsNonEmpty(targetPath: string): Promise<number | null> {
  try {
    const stat = await fsPromises.stat(targetPath);
    return stat.size > 0 ? stat.size : null;
  } catch {
    return null;
  }
}

async function writeAndVerify(targetPath: string, bytes: Buffer): Promise<boolean> {
  await fsPromises.mkdir(path.dirname(targetPath), { recursive: true });
  await fsPromises.writeFile(targetPath, bytes);
  const stat = await fsPromises.stat(targetPath);
  return stat.size === bytes.length && stat.size > 0;
}

/**
 * Migrates one old URL to local disk (HTTP source, or an already-present
 * local file). Blob-backed rows use migrateOneUrlWithKey instead. Returns
 * the new URL on success, or null with a reason. Results are deduped by
 * storage key.
 */
async function migrateOneUrl(url: string): Promise<UrlOutcome> {
  if (url.startsWith(NEW_BASE_URL!)) {
    return { status: 'failed', reason: 'already on new base (skipped)' };
  }
  const resolved = resolveOldUrl(url);
  if (!resolved) return { status: 'failed', reason: 'URL does not match any known old base' };
  const { storageKey } = resolved;

  const cached = dedupe.get(storageKey);
  if (cached) return cached;

  const targetPath = path.join(LOCAL_DIR, storageKey);
  const newUrl = `${NEW_BASE_URL}/media/${storageKey}`;
  let outcome: UrlOutcome;

  if (DRY_RUN) {
    const localSize = await fileExistsNonEmpty(targetPath);
    if (localSize !== null) {
      outcome = { status: 'migrated', newUrl, bytes: localSize, via: 'local' };
    } else {
      const head = await headHttp(url);
      outcome = head.ok
        ? { status: 'migrated', newUrl, bytes: head.bytes ?? 0, via: 'http' }
        : { status: 'failed', reason: 'HTTP HEAD failed (file gone from source)' };
    }
    dedupe.set(storageKey, outcome);
    return outcome;
  }

  // Real run.
  const localSize = await fileExistsNonEmpty(targetPath);
  const bytes = await fetchHttpBytes(url);

  if (bytes && bytes.length > 0) {
    if (localSize !== null && localSize === bytes.length) {
      outcome = { status: 'migrated', newUrl, bytes: bytes.length, via: 'local' };
    } else {
      const ok = await writeAndVerify(targetPath, bytes);
      outcome = ok
        ? { status: 'migrated', newUrl, bytes: bytes.length, via: 'http' }
        : { status: 'failed', reason: 'local write verification failed (size mismatch)' };
    }
  } else if (localSize !== null) {
    // Source is gone but a verified local copy already exists — trust it.
    outcome = { status: 'migrated', newUrl, bytes: localSize, via: 'local' };
  } else {
    outcome = { status: 'failed', reason: 'HTTP fetch failed (file gone from source)' };
  }

  dedupe.set(storageKey, outcome);
  return outcome;
}

type FieldStats = { scanned: number; migrated: number; failed: number; viaBlob: number; viaHttp: number; viaLocal: number };

function newStats(): FieldStats {
  return { scanned: 0, migrated: 0, failed: 0, viaBlob: 0, viaHttp: 0, viaLocal: 0 };
}

function tally(stats: FieldStats, outcome: UrlOutcome, id: string, url: string, label: string) {
  if (outcome.status === 'migrated') {
    stats.migrated += 1;
    if (outcome.via === 'blob') stats.viaBlob += 1;
    else if (outcome.via === 'http') stats.viaHttp += 1;
    else stats.viaLocal += 1;
    if (!DRY_RUN) console.log(`  ok (${outcome.via}, ${outcome.bytes}B): ${label} id=${id}`);
    else console.log(`  [dry-run] would migrate (${outcome.via}, ${outcome.bytes}B): ${label} id=${id} -> ${outcome.newUrl}`);
  } else {
    stats.failed += 1;
    console.log(`  FAILED (${outcome.reason}): ${label} id=${id} url=${url}`);
  }
}

function reportField(label: string, stats: FieldStats) {
  console.log(
    `${label}: ${stats.scanned} scanned, ${stats.migrated} migrated ` +
      `(blob ${stats.viaBlob}, http ${stats.viaHttp}, already-local ${stats.viaLocal}), ${stats.failed} failed\n`,
  );
}

// ---------------------------------------------------------------------------
// 1. ClosetItem.uploadedImageUrl — R2 (and Render, if any) via HTTP only.
// ---------------------------------------------------------------------------
async function migrateClosetItemUploaded(): Promise<FieldStats> {
  const stats = newStats();
  const where = {
    OR: OLD_SOURCES.map((s) =>
      s.kind === 'r2'
        ? { uploadedImageUrl: { startsWith: s.base } }
        : { uploadedImageUrl: { startsWith: `${s.base}/media/` } },
    ),
  };
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.closetItem.findMany({
      where,
      select: { id: true, uploadedImageUrl: true },
      orderBy: { id: 'asc' },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 100,
    });
    if (rows.length === 0) break;
    for (const row of rows) {
      if (!row.uploadedImageUrl) continue;
      stats.scanned += 1;
      const outcome = await migrateOneUrl(row.uploadedImageUrl);
      tally(stats, outcome, row.id, row.uploadedImageUrl, 'closetItem.uploadedImageUrl');
      if (!DRY_RUN && outcome.status === 'migrated') {
        await prisma.closetItem.update({
          where: { id: row.id },
          data: { uploadedImageUrl: outcome.newUrl },
        });
      }
    }
    cursor = rows[rows.length - 1].id;
    if (rows.length < 100) break;
  }
  reportField('closetItem.uploadedImageUrl', stats);
  return stats;
}

// ---------------------------------------------------------------------------
// 2. UploadedImage.publicUrl — R2 + Render, blob-first, one blob at a time.
// ---------------------------------------------------------------------------
async function migrateUploadedImage(): Promise<FieldStats> {
  const stats = newStats();
  const where = {
    OR: OLD_SOURCES.map((s) =>
      s.kind === 'r2'
        ? { publicUrl: { startsWith: s.base } }
        : { publicUrl: { startsWith: `${s.base}/media/` } },
    ),
  };
  let cursor: string | undefined;
  for (;;) {
    // Enumerate WITHOUT the blob — blobs are fetched one row at a time below.
    const rows = await prisma.uploadedImage.findMany({
      where,
      select: { id: true, publicUrl: true, storageKey: true },
      orderBy: { id: 'asc' },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 100,
    });
    if (rows.length === 0) break;
    for (const row of rows) {
      stats.scanned += 1;
      const url = row.publicUrl;
      const resolved = resolveOldUrl(url);
      if (!resolved) {
        stats.failed += 1;
        console.log(`  FAILED (URL does not match any known old base): uploadedImage.publicUrl id=${row.id} url=${url}`);
        continue;
      }
      // Prefer the canonical DB storageKey; warn if the URL disagrees.
      if (resolved.storageKey !== row.storageKey) {
        console.log(
          `  note: uploadedImage id=${row.id} URL key ${resolved.storageKey} != DB storageKey ${row.storageKey} — using DB storageKey`,
        );
      }
      const storageKey = row.storageKey;
      const targetPath = path.join(LOCAL_DIR, storageKey);
      const newUrl = `${NEW_BASE_URL}/media/${storageKey}`;

      // The canonical storage key is the DB column (it is what the app
      // serves and deletes by); the URL-derived key should equal it.
      const outcome = await migrateOneUrlWithKey(url, storageKey, targetPath, newUrl, {
        blobProvider: async () => {
          const r = await prisma.uploadedImage.findUnique({
            where: { id: row.id },
            select: { imageData: true },
          });
          const blob = r?.imageData as Buffer | Uint8Array | null;
          return blob && blob.length > 0 ? Buffer.from(blob) : null;
        },
        blobByteLengthProvider: async () => {
          const r = await prisma.$queryRaw<{ blob_bytes: bigint | null }[]>`
            SELECT octet_length("imageData") AS blob_bytes FROM "UploadedImage" WHERE id = ${row.id}`;
          const v = r[0]?.blob_bytes;
          return v === null || v === undefined ? null : Number(v);
        },
      });
      tally(stats, outcome, row.id, url, 'uploadedImage.publicUrl');
      if (!DRY_RUN && outcome.status === 'migrated') {
        await prisma.uploadedImage.update({
          where: { id: row.id },
          data: { publicUrl: outcome.newUrl },
        });
      }
    }
    cursor = rows[rows.length - 1].id;
    if (rows.length < 100) break;
  }
  reportField('uploadedImage.publicUrl', stats);
  return stats;
}

// Same as migrateOneUrl but the caller supplies the canonical storage key
// (UploadedImage.storageKey) instead of deriving it from the URL.
async function migrateOneUrlWithKey(
  url: string,
  storageKey: string,
  targetPath: string,
  newUrl: string,
  opts: { blobProvider: () => Promise<Buffer | null>; blobByteLengthProvider: () => Promise<number | null> },
): Promise<UrlOutcome> {
  const cached = dedupe.get(storageKey);
  if (cached) return cached;

  let outcome: UrlOutcome;
  if (DRY_RUN) {
    const localSize = await fileExistsNonEmpty(targetPath);
    if (localSize !== null) {
      outcome = { status: 'migrated', newUrl, bytes: localSize, via: 'local' };
    } else {
      const blobBytes = await opts.blobByteLengthProvider();
      if (blobBytes !== null && blobBytes > 0) {
        outcome = { status: 'migrated', newUrl, bytes: blobBytes, via: 'blob' };
      } else {
        const head = await headHttp(url);
        outcome = head.ok
          ? { status: 'migrated', newUrl, bytes: head.bytes ?? 0, via: 'http' }
          : { status: 'failed', reason: 'no blob, HTTP HEAD failed (file gone from source)' };
      }
    }
    dedupe.set(storageKey, outcome);
    return outcome;
  }

  const localSize = await fileExistsNonEmpty(targetPath);
  let bytes: Buffer | null = null;
  let via: 'blob' | 'http' | null = null;

  bytes = await opts.blobProvider();
  if (bytes && bytes.length > 0) via = 'blob';
  else bytes = null;
  if (!bytes) {
    bytes = await fetchHttpBytes(url);
    if (bytes && bytes.length > 0) via = 'http';
    else bytes = null;
  }

  if (bytes && via) {
    if (localSize !== null && localSize === bytes.length) {
      outcome = { status: 'migrated', newUrl, bytes: bytes.length, via: 'local' };
    } else {
      const ok = await writeAndVerify(targetPath, bytes);
      outcome = ok
        ? { status: 'migrated', newUrl, bytes: bytes.length, via }
        : { status: 'failed', reason: 'local write verification failed (size mismatch)' };
    }
    bytes = null;
  } else if (localSize !== null) {
    outcome = { status: 'migrated', newUrl, bytes: localSize, via: 'local' };
  } else {
    outcome = { status: 'failed', reason: 'no blob, HTTP fetch failed (file gone from source)' };
  }
  dedupe.set(storageKey, outcome);
  return outcome;
}

// ---------------------------------------------------------------------------
// 3. SavedTrip.days — recursive JSON walk, rewrite migrated URLs in place.
// ---------------------------------------------------------------------------
async function migrateSavedTripDays(): Promise<FieldStats> {
  const stats = newStats();
  let tripsChanged = 0;
  const trips = await prisma.savedTrip.findMany({
    select: { id: true, days: true },
    orderBy: { id: 'asc' },
  });

  for (const trip of trips) {
    let tripChanged = false;
    const walk = async (value: unknown): Promise<unknown> => {
      if (typeof value === 'string') {
        if (!OLD_SOURCES.some((s) => value.startsWith(s.base))) return value;
        stats.scanned += 1;
        const outcome = await migrateOneUrl(value);
        if (outcome.status === 'migrated') {
          stats.migrated += 1;
          if (outcome.via === 'blob') stats.viaBlob += 1;
          else if (outcome.via === 'http') stats.viaHttp += 1;
          else stats.viaLocal += 1;
          tripChanged = true;
          return outcome.newUrl;
        }
        stats.failed += 1;
        console.log(`  FAILED (${outcome.reason}): savedTrip.days trip=${trip.id} url=${value}`);
        return value; // leave failed URLs pointing at the old base
      }
      if (Array.isArray(value)) {
        const out: unknown[] = [];
        for (const item of value) out.push(await walk(item));
        return out;
      }
      if (value !== null && typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          out[k] = await walk(v);
        }
        return out;
      }
      return value;
    };

    const newDays = await walk(trip.days);
    if (!DRY_RUN && tripChanged) {
      // newDays is plain JSON-safe data (walk only replaces strings) —
      // safe to treat as Prisma.InputJsonValue without re-validating.
      await prisma.savedTrip.update({
        where: { id: trip.id },
        data: { days: newDays as Prisma.InputJsonValue },
      });
      tripsChanged += 1;
    } else if (DRY_RUN && tripChanged) {
      console.log(`  [dry-run] would rewrite URLs in savedTrip id=${trip.id}`);
      tripsChanged += 1;
    }
  }
  console.log(`savedTrip.days: ${trips.length} trips, ${tripsChanged} with URLs rewritten`);
  reportField('savedTrip.days (URLs)', stats);
  return stats;
}

async function main() {
  console.log(
    `${DRY_RUN ? '[DRY RUN] ' : ''}Migrating remaining images: R2 ${R2_BASE_URL} + Render ${RENDER_BASE_URLS.join(', ')} -> ${NEW_BASE_URL}, local dir ${LOCAL_DIR}\n`,
  );

  // R2 reachability pre-check (one HEAD against the first R2 candidate).
  const firstR2 = await prisma.closetItem.findFirst({
    where: { uploadedImageUrl: { startsWith: R2_BASE_URL } },
    select: { uploadedImageUrl: true },
  });
  if (firstR2?.uploadedImageUrl) {
    const head = await headHttp(firstR2.uploadedImageUrl);
    console.log(`R2 pre-check: ${head.ok ? `reachable (${head.bytes ?? '?'} bytes on probe)` : 'UNREACHABLE — R2 rows will fail, check network/bucket publicity'}\n`);
  } else {
    console.log('R2 pre-check: no R2 candidate rows found, skipping\n');
  }

  const s1 = await migrateClosetItemUploaded();
  const s2 = await migrateUploadedImage();
  const s3 = await migrateSavedTripDays();

  const totalFailed = s1.failed + s2.failed + s3.failed;
  if (totalFailed > 0) {
    console.log(`Done with ${totalFailed} failed URL(s) — see FAILED lines above. Run find-unmigrated-urls.ts (and re-check R2/Render refs) to confirm what is left.`);
    process.exitCode = 1;
  } else {
    console.log('Done, no failures. Run find-unmigrated-urls.ts (and re-check R2/Render refs) to confirm nothing is left.');
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
