// Self-hosting migration — diagnostic for "Sketch unavailable" on saved
// outfits / week plan after the self-hosted cutover.
//
// Why this exists: saved outfits and week-plan entries do NOT render from
// their stored `recommendation.sketchImageUrl`. The frontend
// (lib/saved-outfits-storage.ts / lib/week-plan-storage.ts) rebuilds the
// sketch URI at load time as `${apiBaseUrl}/outfits/{requestId}/sketch/{tier}`
// — a live route (backend/src/modules/outfits/outfits.routes.ts) that looks
// up OutfitResult by requestId, then TierResult by (outfitResultId, tier),
// and serves bytes from TierResult.sketchImageData (DB blob) if present,
// else 302-redirects to /media/<sketchStorageKey> (which needs a real file
// on local disk — no DB fallback at that layer). So whether a saved
// outfit's sketch renders depends entirely on whether that specific
// OutfitResult/TierResult row made it into this environment's Postgres
// with its blob (or a locally-present file) intact — this is purely a
// question of data-migration completeness, not application code.
//
// This script is READ-ONLY. It never writes to the database or disk. Run
// it directly against the target Postgres (dev first, then prod) to
// quantify the problem precisely before deciding on a fix.
//
// Usage (from backend/, or inside the NAS API container where DATABASE_URL
// is already in the environment):
//   DATABASE_URL=postgresql://... npx tsx scripts/verify-saved-sketch-availability.ts [--samples=20]

import { prisma } from '../src/db/prisma.js';

type TierSlug = 'business' | 'smart-casual' | 'casual';

function toPrismaTier(tier: TierSlug): 'BUSINESS' | 'SMART_CASUAL' | 'CASUAL' {
  if (tier === 'business') return 'BUSINESS';
  if (tier === 'smart-casual') return 'SMART_CASUAL';
  return 'CASUAL';
}

const SAMPLES = Number(process.argv.find((a) => a.startsWith('--samples='))?.split('=')[1] ?? '20');

type Ref = {
  source: 'saved-outfit' | 'week-plan';
  rowId: string;
  supabaseUserId: string;
  requestId: string;
  tier: TierSlug;
  label: string; // dayKey for week-plan, savedAt for saved-outfit
};

async function collectSavedOutfitRefs(): Promise<Ref[]> {
  const refs: Ref[] = [];
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.savedOutfitSync.findMany({
      where: { deletedAt: null },
      select: { id: true, supabaseUserId: true, requestId: true, recommendation: true, savedAt: true },
      orderBy: { id: 'asc' },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 200,
    });
    if (rows.length === 0) break;
    for (const row of rows) {
      const tier = (row.recommendation as { tier?: string } | null)?.tier as TierSlug | undefined;
      if (!tier) {
        console.log(`  WARN: saved-outfit id=${row.id} has no recommendation.tier — skipping`);
        continue;
      }
      refs.push({
        source: 'saved-outfit',
        rowId: row.id,
        supabaseUserId: row.supabaseUserId,
        requestId: row.requestId,
        tier,
        label: row.savedAt.toISOString(),
      });
    }
    cursor = rows[rows.length - 1].id;
    if (rows.length < 200) break;
  }
  return refs;
}

async function collectWeekPlanRefs(): Promise<Ref[]> {
  const refs: Ref[] = [];
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.weekPlanSync.findMany({
      where: { deletedAt: null },
      select: { id: true, supabaseUserId: true, requestId: true, recommendation: true, dayKey: true },
      orderBy: { id: 'asc' },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 200,
    });
    if (rows.length === 0) break;
    for (const row of rows) {
      const tier = (row.recommendation as { tier?: string } | null)?.tier as TierSlug | undefined;
      if (!tier) {
        console.log(`  WARN: week-plan id=${row.id} has no recommendation.tier — skipping`);
        continue;
      }
      refs.push({
        source: 'week-plan',
        rowId: row.id,
        supabaseUserId: row.supabaseUserId,
        requestId: row.requestId,
        tier,
        label: row.dayKey,
      });
    }
    cursor = rows[rows.length - 1].id;
    if (rows.length < 200) break;
  }
  return refs;
}

type Category =
  | 'ok_has_blob'
  | 'at_risk_storage_key_only'
  | 'broken_no_blob_no_storage_key'
  | 'broken_tier_result_missing'
  | 'broken_tier_not_ready'
  | 'broken_outfit_result_missing';

async function classify(ref: Ref, outfitResultIdCache: Map<string, string | null>): Promise<Category> {
  let outfitResultId = outfitResultIdCache.get(ref.requestId);
  if (outfitResultId === undefined) {
    const outfitResult = await prisma.outfitResult.findUnique({
      where: { requestId: ref.requestId },
      select: { id: true },
    });
    outfitResultId = outfitResult?.id ?? null;
    outfitResultIdCache.set(ref.requestId, outfitResultId);
  }
  if (!outfitResultId) return 'broken_outfit_result_missing';

  const tierResult = await prisma.tierResult.findUnique({
    where: { outfitResultId_tier: { outfitResultId, tier: toPrismaTier(ref.tier) } },
    select: { id: true, sketchStatus: true, sketchStorageKey: true },
  });
  if (!tierResult) return 'broken_tier_result_missing';
  if (tierResult.sketchStatus !== 'ready') return 'broken_tier_not_ready';

  const blobCheck = await prisma.$queryRaw<{ bytes: bigint | null }[]>`
    SELECT octet_length("sketchImageData") AS bytes FROM "TierResult" WHERE "id" = ${tierResult.id}`;
  const hasBlob = (blobCheck[0]?.bytes ?? null) !== null && Number(blobCheck[0]?.bytes ?? 0) > 0;
  if (hasBlob) return 'ok_has_blob';
  if (tierResult.sketchStorageKey) return 'at_risk_storage_key_only';
  return 'broken_no_blob_no_storage_key';
}

async function main() {
  console.log('Scanning saved outfits + week plan for sketch availability...\n');

  const [savedOutfitRefs, weekPlanRefs] = await Promise.all([collectSavedOutfitRefs(), collectWeekPlanRefs()]);
  const refs = [...savedOutfitRefs, ...weekPlanRefs];
  console.log(`Found ${savedOutfitRefs.length} saved-outfit rows, ${weekPlanRefs.length} week-plan rows (${refs.length} total, not deduped).\n`);

  const outfitResultIdCache = new Map<string, string | null>();
  const counts: Record<Category, number> = {
    ok_has_blob: 0,
    at_risk_storage_key_only: 0,
    broken_no_blob_no_storage_key: 0,
    broken_tier_result_missing: 0,
    broken_tier_not_ready: 0,
    broken_outfit_result_missing: 0,
  };
  const samples: Record<Category, Ref[]> = {
    ok_has_blob: [],
    at_risk_storage_key_only: [],
    broken_no_blob_no_storage_key: [],
    broken_tier_result_missing: [],
    broken_tier_not_ready: [],
    broken_outfit_result_missing: [],
  };

  for (const ref of refs) {
    const category = await classify(ref, outfitResultIdCache);
    counts[category] += 1;
    if (samples[category].length < SAMPLES) samples[category].push(ref);
  }

  console.log('--- Results ---');
  for (const [category, count] of Object.entries(counts)) {
    console.log(`${category}: ${count}`);
  }

  const brokenTotal =
    counts.broken_no_blob_no_storage_key +
    counts.broken_tier_result_missing +
    counts.broken_tier_not_ready +
    counts.broken_outfit_result_missing;
  console.log(`\nTotal broken (sketch can never load, needs data recovery or regeneration): ${brokenTotal}`);
  console.log(`Total at-risk (depends on a local-disk file that may or may not exist): ${counts.at_risk_storage_key_only}`);
  console.log(`Total healthy: ${counts.ok_has_blob}\n`);

  for (const [category, rows] of Object.entries(samples)) {
    if (rows.length === 0) continue;
    console.log(`\nSample ${category} (up to ${SAMPLES}):`);
    for (const r of rows) {
      console.log(`  ${r.source} rowId=${r.rowId} user=${r.supabaseUserId} requestId=${r.requestId} tier=${r.tier} (${r.label})`);
    }
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
