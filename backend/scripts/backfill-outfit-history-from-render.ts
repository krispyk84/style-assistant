// Self-hosting migration -- backfill missing OutfitRequest/OutfitResult/
// TierResult rows directly from Render's LIVE production Postgres.
//
// Why this is needed: self-hosting/migration/01-migrate-database-and-auth.md's
// step 3 (the Prisma-managed public schema dump) was found to have used the
// wrong source database on the original run (see that doc's 2026-12-05
// correction). verify-saved-sketch-availability.ts's re-run after backfilling
// SavedOutfitSync/WeekPlanSync found 90 rows whose OutfitResult is entirely
// missing from the NAS's Postgres -- these never made it across. This script
// copies them directly from Render while it's still up, rather than
// re-running a full schema dump (safer: idempotent, only touches what's
// actually missing, doesn't risk clobbering anything written on the NAS
// since the cutover).
//
// Copies in FK-safe order: OutfitRequest -> OutfitResult -> TierResult.
// Skips (never overwrites) anything that already exists in the target at
// each level -- safe to re-run. TierResult.sketchImageData (the blob) is
// fetched one row at a time, never in bulk, same memory-safety discipline
// as migrate-remaining-images.ts. TierResult.sketchImageUrl is copied
// as-is: it's always the app's own stable route
// (${BASE_URL}/outfits/:requestId/sketch/:tier), which is
// environment-agnostic and needs no rewrite.
//
// OutfitRequest.profileId / .anchorImageId are nullable FKs (onDelete:
// SetNull) -- if the referenced UserProfile/UploadedImage row isn't
// present in the target, the field is set to null rather than failing the
// whole row; this script's job is recovering sketch-rendering ability, not
// anchor-image provenance.
//
// Usage (from backend/, or inside the NAS API container):
//   SOURCE_RENDER_DATABASE_URL=postgresql://...  (Render's production
//     Postgres connection string -- backend/.env's current DATABASE_URL,
//     or Render's dashboard)
//   DATABASE_URL=postgresql://...  (the target -- same DB the backend's
//     Prisma client already points at)
//   [SUPABASE_USER_ID=...]  (optional -- restrict to one user's requests;
//     omit to copy every missing row for every user)
//   npx tsx scripts/backfill-outfit-history-from-render.ts [--dry-run]

import { PrismaClient, Prisma } from '@prisma/client';
import { prisma as target } from '../src/db/prisma.js';

const SOURCE_URL = process.env.SOURCE_RENDER_DATABASE_URL;
const SUPABASE_USER_ID = process.env.SUPABASE_USER_ID;
const DRY_RUN = process.argv.includes('--dry-run');

if (!SOURCE_URL) {
  console.error(
    'Usage: SOURCE_RENDER_DATABASE_URL=... DATABASE_URL=... [SUPABASE_USER_ID=...] npx tsx scripts/backfill-outfit-history-from-render.ts [--dry-run]',
  );
  process.exit(1);
}

const source = new PrismaClient({ datasources: { db: { url: SOURCE_URL } } });

const stats = {
  requestsScanned: 0,
  requestsInserted: 0,
  requestsSkipped: 0,
  resultsInserted: 0,
  resultsSkipped: 0,
  resultsNoneOnSource: 0,
  tierResultsInserted: 0,
  tierResultsSkipped: 0,
};

async function profileExistsInTarget(profileId: string | null): Promise<boolean> {
  if (!profileId) return false;
  const row = await target.userProfile.findUnique({ where: { id: profileId }, select: { id: true } });
  return row !== null;
}

async function anchorImageExistsInTarget(anchorImageId: string | null): Promise<boolean> {
  if (!anchorImageId) return false;
  const row = await target.uploadedImage.findUnique({ where: { id: anchorImageId }, select: { id: true } });
  return row !== null;
}

async function backfillOutfitRequest(req: NonNullable<Awaited<ReturnType<typeof source.outfitRequest.findFirst>>>) {
  const existing = await target.outfitRequest.findUnique({ where: { id: req.id }, select: { id: true } });
  if (existing) {
    stats.requestsSkipped += 1;
    return;
  }

  const profileOk = await profileExistsInTarget(req.profileId);
  const anchorImageOk = await anchorImageExistsInTarget(req.anchorImageId);

  if (DRY_RUN) {
    console.log(
      `  [dry-run] would insert OutfitRequest id=${req.id}` +
        `${req.profileId && !profileOk ? ' (profileId dropped, not in target)' : ''}` +
        `${req.anchorImageId && !anchorImageOk ? ' (anchorImageId dropped, not in target)' : ''}`,
    );
    stats.requestsInserted += 1;
    return;
  }

  await target.outfitRequest.create({
    data: {
      id: req.id,
      profileId: profileOk ? req.profileId : null,
      supabaseUserId: req.supabaseUserId,
      anchorImageId: anchorImageOk ? req.anchorImageId : null,
      anchorItemDescription: req.anchorItemDescription,
      anchorImageUrl: req.anchorImageUrl,
      photoPending: req.photoPending,
      selectedTiers: req.selectedTiers,
      weatherContext: req.weatherContext as Prisma.InputJsonValue | undefined,
      promptVersion: req.promptVersion,
      status: req.status,
      createdAt: req.createdAt,
      updatedAt: req.updatedAt,
    },
  });
  stats.requestsInserted += 1;
}

async function backfillOutfitResult(requestId: string) {
  const existing = await target.outfitResult.findUnique({ where: { requestId }, select: { id: true } });
  if (existing) {
    stats.resultsSkipped += 1;
    return existing.id;
  }

  const sourceResult = await source.outfitResult.findUnique({ where: { requestId } });
  if (!sourceResult) {
    stats.resultsNoneOnSource += 1;
    return null;
  }

  if (DRY_RUN) {
    console.log(`  [dry-run] would insert OutfitResult id=${sourceResult.id} requestId=${requestId}`);
    stats.resultsInserted += 1;
    return sourceResult.id;
  }

  await target.outfitResult.create({
    data: {
      id: sourceResult.id,
      requestId: sourceResult.requestId,
      status: sourceResult.status,
      provider: sourceResult.provider,
      rawResponse: sourceResult.rawResponse as Prisma.InputJsonValue | undefined,
      generatedAt: sourceResult.generatedAt,
      createdAt: sourceResult.createdAt,
      updatedAt: sourceResult.updatedAt,
    },
  });
  stats.resultsInserted += 1;
  return sourceResult.id;
}

async function backfillTierResults(outfitResultId: string) {
  // Scalar fields only -- the blob is fetched per-row below, never in bulk.
  const sourceTiers = await source.tierResult.findMany({
    where: { outfitResultId },
    select: {
      id: true,
      outfitResultId: true,
      tier: true,
      title: true,
      anchorItem: true,
      keyPieces: true,
      shoes: true,
      accessories: true,
      fitNotes: true,
      whyItWorks: true,
      stylingDirection: true,
      detailNotes: true,
      sketchStatus: true,
      sketchImageUrl: true,
      sketchStorageKey: true,
      sketchMimeType: true,
      sketchErrorCode: true,
      sketchErrorMessage: true,
      variantIndex: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  for (const tr of sourceTiers) {
    const existing = await target.tierResult.findUnique({ where: { id: tr.id }, select: { id: true } });
    if (existing) {
      stats.tierResultsSkipped += 1;
      continue;
    }

    if (DRY_RUN) {
      console.log(`    [dry-run] would insert TierResult id=${tr.id} tier=${tr.tier} status=${tr.sketchStatus}`);
      stats.tierResultsInserted += 1;
      continue;
    }

    // Blob fetched one row at a time, released immediately after use.
    const blobRow = await source.tierResult.findUnique({ where: { id: tr.id }, select: { sketchImageData: true } });

    await target.tierResult.create({
      data: {
        id: tr.id,
        outfitResultId: tr.outfitResultId,
        tier: tr.tier,
        title: tr.title,
        anchorItem: tr.anchorItem,
        keyPieces: tr.keyPieces as Prisma.InputJsonValue,
        shoes: tr.shoes as Prisma.InputJsonValue,
        accessories: tr.accessories as Prisma.InputJsonValue,
        fitNotes: tr.fitNotes as Prisma.InputJsonValue,
        whyItWorks: tr.whyItWorks,
        stylingDirection: tr.stylingDirection,
        detailNotes: tr.detailNotes as Prisma.InputJsonValue,
        sketchStatus: tr.sketchStatus,
        sketchImageUrl: tr.sketchImageUrl,
        sketchStorageKey: tr.sketchStorageKey,
        sketchMimeType: tr.sketchMimeType,
        sketchImageData: blobRow?.sketchImageData ?? null,
        sketchErrorCode: tr.sketchErrorCode,
        sketchErrorMessage: tr.sketchErrorMessage,
        variantIndex: tr.variantIndex,
        createdAt: tr.createdAt,
        updatedAt: tr.updatedAt,
      },
    });
    stats.tierResultsInserted += 1;
  }
}

async function main() {
  console.log(
    `${DRY_RUN ? '[DRY RUN] ' : ''}Backfilling OutfitRequest/OutfitResult/TierResult from Render` +
      `${SUPABASE_USER_ID ? ` (user=${SUPABASE_USER_ID} only)` : ' (all users)'}...\n`,
  );

  let cursor: string | undefined;
  for (;;) {
    const rows = await source.outfitRequest.findMany({
      where: SUPABASE_USER_ID ? { supabaseUserId: SUPABASE_USER_ID } : {},
      orderBy: { id: 'asc' },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 50,
    });
    if (rows.length === 0) break;

    for (const req of rows) {
      stats.requestsScanned += 1;
      await backfillOutfitRequest(req);
      const outfitResultId = await backfillOutfitResult(req.id);
      if (outfitResultId) {
        await backfillTierResults(outfitResultId);
      }
    }

    cursor = rows[rows.length - 1].id;
    if (rows.length < 50) break;
  }

  console.log('\n--- Done ---');
  console.log(`OutfitRequest: ${stats.requestsScanned} scanned, ${stats.requestsInserted} inserted, ${stats.requestsSkipped} already present`);
  console.log(`OutfitResult: ${stats.resultsInserted} inserted, ${stats.resultsSkipped} already present, ${stats.resultsNoneOnSource} have no result on source either`);
  console.log(`TierResult: ${stats.tierResultsInserted} inserted, ${stats.tierResultsSkipped} already present`);
  console.log('\nRe-run backend/scripts/verify-saved-sketch-availability.ts to confirm.');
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
