// Self-hosting migration — backstop for migrate-images-to-local-disk.ts.
// After running that script, nothing should still reference the OLD
// domain. This re-scans every field it migrated and reports anything left
// over, plus anything matching OLD_BASE_URL that isn't `/media/*` shaped
// (e.g. an S3 URL, which migrate-images-to-local-disk.ts deliberately
// skips — flagged here instead of silently migrated, since an S3-backed
// image needs a different migration path this repo doesn't automate: pull
// it from the bucket directly, not from the old Render domain).
//
// Usage: OLD_BASE_URL=https://style-assistant-7lli.onrender.com DATABASE_URL=... npx tsx scripts/find-unmigrated-urls.ts

import { prisma } from '../src/db/prisma.js';

const OLD_BASE_URL = process.env.OLD_BASE_URL;
if (!OLD_BASE_URL) {
  console.error('Usage: OLD_BASE_URL=... npx tsx scripts/find-unmigrated-urls.ts');
  process.exit(1);
}

const FIELDS: { model: string; idField: string; urlField: string }[] = [
  { model: 'outfitRequest', idField: 'id', urlField: 'anchorImageUrl' },
  { model: 'tierResult', idField: 'id', urlField: 'sketchImageUrl' },
  { model: 'closetItem', idField: 'id', urlField: 'uploadedImageUrl' },
  { model: 'closetItem', idField: 'id', urlField: 'sketchImageUrl' },
  { model: 'closetSketchJob', idField: 'id', urlField: 'sketchImageUrl' },
  { model: 'userFragrance', idField: 'id', urlField: 'originalImageUrl' },
  { model: 'userFragrance', idField: 'id', urlField: 'bottleSketchUrl' },
  { model: 'haircutSession', idField: 'id', urlField: 'headshotImageUrl' },
  { model: 'compatibilityCheck', idField: 'id', urlField: 'imageUrl' },
  { model: 'selfieReview', idField: 'id', urlField: 'imageUrl' },
  { model: 'tripAnchor', idField: 'id', urlField: 'imageUrl' },
];

async function main() {
  let totalLeftover = 0;
  for (const field of FIELDS) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const model = (prisma as any)[field.model];
    const rows: Record<string, unknown>[] = await model.findMany({
      where: { [field.urlField]: { contains: OLD_BASE_URL } },
      select: { [field.idField]: true, [field.urlField]: true },
    });
    if (rows.length > 0) {
      totalLeftover += rows.length;
      console.log(`${field.model}.${field.urlField}: ${rows.length} row(s) still reference the old domain:`);
      for (const row of rows.slice(0, 10)) {
        console.log(`    id=${row[field.idField]} url=${row[field.urlField]}`);
      }
      if (rows.length > 10) console.log(`    ...and ${rows.length - 10} more`);
    }
  }
  if (totalLeftover === 0) {
    console.log('No leftover references to the old domain in any checked field.');
  } else {
    console.log(`\n${totalLeftover} row(s) total still need attention before the old infrastructure is decommissioned.`);
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
