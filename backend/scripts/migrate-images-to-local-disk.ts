// Self-hosting migration — image migration + URL reconciliation.
//
// Every image-bearing row's URL field was built from the OLD
// STORAGE_PUBLIC_BASE_URL (the Render domain, or an S3 bucket). Once the
// backend is redeployed on the NAS with a NEW STORAGE_PUBLIC_BASE_URL, those
// stored URLs would 404 unless rewritten — this script downloads every
// image's bytes to the NAS's local-disk uploads directory (preserving the
// existing storageKey path layout exactly, so nothing else about the app's
// media-serving routes needs to change) and rewrites each row's URL field
// to point at the new base URL.
//
// Source for each image's bytes, in priority order:
//   1. The row's own DB-blob fallback column (sketchImageData / imageData),
//      if present — added specifically so images survive Render's
//      ephemeral disk; reading from here needs no network call to the OLD
//      infrastructure at all.
//   2. An HTTP fetch of the OLD url — only reachable while the OLD
//      Render/S3 infrastructure is still up, so run this BEFORE
//      decommissioning anything (the migration objectives explicitly keep
//      Render/Supabase running during this work for exactly this reason).
//
// Run against DEV first (point DATABASE_URL at the dev target, OLD_BASE_URL
// at whatever the dev backend's current public URL is) and verify with
// ../../self-hosting/docs/VALIDATION-CHECKLIST.md before ever running this
// against production data.
//
// Usage (from backend/):
//   OLD_BASE_URL=https://style-assistant-7lli.onrender.com \
//   NEW_BASE_URL=https://api.yourdomain.example \
//   LOCAL_DIR=/app/uploads \
//   DATABASE_URL=postgresql://... \
//   npx tsx scripts/migrate-images-to-local-disk.ts [--dry-run]
//
// --dry-run reports what WOULD change (counts, bytes, which rows) without
// writing any file or touching the database — always run this first.

import path from 'node:path';
import { promises as fsPromises } from 'node:fs';

import { prisma } from '../src/db/prisma.js';

const OLD_BASE_URL = process.env.OLD_BASE_URL;
const NEW_BASE_URL = process.env.NEW_BASE_URL;
const LOCAL_DIR = process.env.LOCAL_DIR ?? '/app/uploads';
const DRY_RUN = process.argv.includes('--dry-run');

if (!OLD_BASE_URL || !NEW_BASE_URL) {
  console.error('Usage: OLD_BASE_URL=... NEW_BASE_URL=... [LOCAL_DIR=/app/uploads] npx tsx scripts/migrate-images-to-local-disk.ts [--dry-run]');
  process.exit(1);
}

const OLD_MEDIA_PREFIX = `${OLD_BASE_URL}/media/`;

type FieldSpec = {
  model: string; // Prisma Client property name, e.g. "closetItem"
  idField: string;
  urlField: string;
  blobField?: string; // paired Bytes? column, if one exists for this field
};

// Every image/sketch URL field in the schema (backend/prisma/schema.prisma)
// — keep this list in sync with the schema; a field left off here is
// silently not migrated (reported as a leftover old-domain URL by
// ./find-unmigrated-urls.ts, which is the backstop for exactly that).
// NOTE on TierResult.sketchImageUrl: it is deliberately NOT in this list.
// Unlike every other field here, it is never set to a `/media/...` URL —
// tier-sketch.service.ts always sets it to the app's own stable route
// (`${BASE_URL}/outfits/:requestId/sketch/:tier`), which is
// environment-agnostic by design and needs no rewrite. That route serves
// bytes from TierResult.sketchImageData directly; an entry here matching
// on `/media/` would silently match zero rows and migrate nothing. See
// ./verify-saved-sketch-availability.ts for the actual risk surface on
// this model (rows whose blob is missing and whose sketchStorageKey-based
// fallback file may not exist on local disk).
const FIELD_SPECS: FieldSpec[] = [
  { model: 'outfitRequest', idField: 'id', urlField: 'anchorImageUrl' },
  { model: 'closetItem', idField: 'id', urlField: 'uploadedImageUrl' },
  { model: 'closetItem', idField: 'id', urlField: 'sketchImageUrl', blobField: 'sketchImageData' },
  { model: 'closetSketchJob', idField: 'id', urlField: 'sketchImageUrl', blobField: 'sketchImageData' },
  { model: 'userFragrance', idField: 'id', urlField: 'originalImageUrl' },
  { model: 'userFragrance', idField: 'id', urlField: 'bottleSketchUrl' },
  { model: 'haircutSession', idField: 'id', urlField: 'headshotImageUrl' },
  { model: 'compatibilityCheck', idField: 'id', urlField: 'imageUrl' },
  { model: 'selfieReview', idField: 'id', urlField: 'imageUrl' },
  { model: 'tripAnchor', idField: 'id', urlField: 'imageUrl' },
];

function extensionFromContentType(contentType: string): string {
  if (contentType.includes('png')) return '.png';
  if (contentType.includes('webp')) return '.webp';
  return '.jpg';
}

/** Fetches bytes for one URL, either from the paired blob or over HTTP from the old URL. Returns null if neither source has anything. */
async function fetchBytes(url: string, blob: Buffer | Uint8Array | null | undefined): Promise<{ buffer: Buffer; extension: string } | null> {
  if (blob && blob.length > 0) {
    const extension = path.extname(new URL(url).pathname) || '.jpg';
    return { buffer: Buffer.from(blob), extension };
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') ?? '';
    return { buffer: Buffer.from(await res.arrayBuffer()), extension: extensionFromContentType(contentType) };
  } catch {
    return null;
  }
}

function storageKeyFromUrl(url: string): string | null {
  if (!url.startsWith(OLD_MEDIA_PREFIX)) return null;
  return url.slice(OLD_MEDIA_PREFIX.length);
}

async function migrateField(spec: FieldSpec) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const model = (prisma as any)[spec.model];
  const select: Record<string, boolean> = { [spec.idField]: true, [spec.urlField]: true };
  if (spec.blobField) select[spec.blobField] = true;

  const rows: Record<string, unknown>[] = await model.findMany({
    where: { [spec.urlField]: { startsWith: OLD_MEDIA_PREFIX } },
    select,
  });

  let migrated = 0;
  let failed = 0;

  for (const row of rows) {
    const url = row[spec.urlField] as string;
    const storageKey = storageKeyFromUrl(url);
    if (!storageKey) continue; // not one of ours (e.g. an S3 URL) — leave alone, flagged separately by find-unmigrated-urls.ts

    const blob = spec.blobField ? (row[spec.blobField] as Buffer | Uint8Array | null) : null;
    const bytes = await fetchBytes(url, blob);
    if (!bytes) {
      failed += 1;
      console.log(`  FAILED (no blob, HTTP fetch failed): ${spec.model}.${spec.urlField} id=${row[spec.idField]} url=${url}`);
      continue;
    }

    const targetPath = path.join(LOCAL_DIR, storageKey);
    const newUrl = `${NEW_BASE_URL}/media/${storageKey}`;

    if (DRY_RUN) {
      console.log(`  [dry-run] would write ${bytes.buffer.length}B to ${targetPath}, rewrite url -> ${newUrl}`);
      migrated += 1;
      continue;
    }

    await fsPromises.mkdir(path.dirname(targetPath), { recursive: true });
    await fsPromises.writeFile(targetPath, bytes.buffer);
    await model.update({ where: { [spec.idField]: row[spec.idField] }, data: { [spec.urlField]: newUrl } });
    migrated += 1;
  }

  console.log(`${spec.model}.${spec.urlField}: ${rows.length} rows with an old-domain URL, ${migrated} migrated, ${failed} failed`);
}

async function main() {
  console.log(`${DRY_RUN ? '[DRY RUN] ' : ''}Migrating images: ${OLD_BASE_URL} -> ${NEW_BASE_URL}, local dir ${LOCAL_DIR}\n`);
  for (const spec of FIELD_SPECS) {
    await migrateField(spec);
  }
  console.log('\nDone. Run find-unmigrated-urls.ts to confirm no old-domain URLs remain.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
