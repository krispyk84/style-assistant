// On-device repository for outfitRequests/outfitResults/tierResults
// (lib/db/schema.ts), ported as part of the local-first migration's
// "Create a Look" cutover. Mirrors
// backend/src/modules/outfits/outfits.repository.ts's shape (Prisma ->
// Drizzle) closely, including its two defining design choices:
//
// 1. ADDITIVE per-tier upsert (upsertGeneratedOutfit): one tierResults row
//    per tier, upserted independently inside the same call -- this is what
//    makes progressive per-tier generation work (the frontend calls
//    generateOutfits once per tier, sequentially; each call's response
//    only carries ONE recommendation when generateOnlyTier is set, and
//    must never wipe the other tiers' already-persisted rows).
// 2. rawResponse JSON snapshot on outfitResults, mirroring the relational
//    columns' limitations: outfitRequests' own columns only capture the
//    PRIMARY anchor (one path, one description) and a handful of top-level
//    fields -- everything else CreateLookInput carries (the full
//    anchorItems[] array for multi-anchor requests, vibeKeywords,
//    additionalDetails, includeBag/includeHat, manualSeason, trendiness,
//    fragranceVariety, closetOnly, stylistId, hemisphere/region, and each
//    tier's fragranceRecommendations) is read back from this snapshot,
//    exactly like the backend's own mapToOutfitResponse does.
//
// Same pattern as every other repository here: functions take `database`
// as a required param, never importing the real db singleton directly.
// All image paths in the shapes below are RELATIVE local storage keys
// (lib/images/local-image-store.ts), not resolved URIs -- resolving them
// is the calling service's job, same division of labor as
// lib/db/mappers/closet-item-mapper.ts vs. this repository.

import { eq, and, desc, inArray, sql } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { outfitRequests, outfitResults, tierResults, savedOutfits, weekPlanItems } from '../schema';
import type {
  OutfitFrameworkDto,
  OutfitPieceDto,
  OutfitTierSlug,
  FragranceRecommendationDto,
} from '@/domain/contracts/outfits.contracts';

// ── Local (on-device) shapes ─────────────────────────────────────────────────

export type LocalAnchorItem = { description: string; imagePath?: string | null };

export type LocalTierRecommendation = {
  tier: OutfitTierSlug;
  title: string;
  anchorItem: string;
  keyPieces: OutfitPieceDto[];
  shoes: OutfitPieceDto[];
  accessories: OutfitPieceDto[];
  fitNotes: string[];
  whyItWorks: string;
  stylingDirection: string;
  detailNotes: string[];
  sketchStatus: 'pending' | 'ready' | 'failed';
  sketchImagePath: string | null;
  sketchErrorCode?: string | null;
  sketchErrorMessage?: string | null;
  /**
   * Corrective Pass Phase 2 (P1 decoupling): the sketch job this tier's
   * illustration is registered under in the shared sketch-job registry.
   * Persisted (via outfitResults' rawResponse snapshot) so a pending
   * sketch survives remount/restart and a re-opened/polling screen can
   * re-attach it via getOutfitSketch(jobId). Absent for rows written
   * before this field existed.
   */
  sketchJobId?: string | null;
  variantIndex: number;
  closetItemIds?: string[];
  framework?: OutfitFrameworkDto;
  fragranceRecommendations?: FragranceRecommendationDto[];
};

export type LocalOutfitResponse = {
  requestId: string;
  status: 'completed';
  generatedAt: string;
  input: {
    anchorItems?: LocalAnchorItem[];
    anchorItemDescription: string;
    vibeKeywords?: string;
    anchorImagePath: string | null;
    photoPending: boolean;
    selectedTiers: OutfitTierSlug[];
    weatherContext?: unknown;
    manualSeason?: string | null;
    hemisphere?: string;
    region?: string;
    includeBag?: boolean;
    includeHat?: boolean;
    closetOnly?: boolean;
    /**
     * Wardrobe (collection) the generation was constrained to (C04).
     * Persisted through the rawResponse snapshot so a reopened result
     * still carries its provenance. Null/absent means All my closet.
     */
    collectionId?: string | null;
    /**
     * Response-only provenance (C04): true when the starting piece was a
     * closet item outside the chosen wardrobe, allowed as an explicit
     * exception. Persisted alongside collectionId.
     */
    anchorOutsideCollection?: boolean;
    additionalDetails?: string;
    trendiness?: number;
    fragranceVariety?: number;
    stylistId?: string;
  };
  recommendations: LocalTierRecommendation[];
};

type RawResponseSnapshot = {
  input?: Omit<LocalOutfitResponse['input'], 'anchorImagePath'>;
  // Per-tier composition the relational columns don't capture — D8: without
  // these, closetItemIds/framework are lost on reload (Tier Detail,
  // reopening from history, refetch, regenerate), and closet-only looks
  // fall back to fuzzy "Best closet match" captions. Merged per tier by
  // upsertGeneratedOutfit's existing snapshot merge, same as
  // fragranceRecommendations. sketchJobId rides the same snapshot (Phase 2
  // P1 decoupling) so a pending sketch survives remount/restart.
  recommendations?: Array<{ tier?: OutfitTierSlug; sketchJobId?: string | null; fragranceRecommendations?: FragranceRecommendationDto[]; closetItemIds?: string[]; framework?: OutfitFrameworkDto }>;
};

function serializePiece(piece: OutfitPieceDto): string {
  return JSON.stringify(piece);
}

function deserializePiece(s: unknown): OutfitPieceDto {
  if (typeof s !== 'string') return { display_name: String(s), metadata: null };
  try {
    const parsed: unknown = JSON.parse(s);
    if (parsed && typeof parsed === 'object' && 'display_name' in parsed && typeof (parsed as { display_name: unknown }).display_name === 'string') {
      return parsed as OutfitPieceDto;
    }
  } catch {
    // Not JSON — legacy plain string
  }
  return { display_name: s, metadata: null };
}

// ── Mapping (DB rows -> LocalOutfitResponse) ────────────────────────────────

type OutfitRequestRow = typeof outfitRequests.$inferSelect;
type OutfitResultRow = typeof outfitResults.$inferSelect;
type TierResultRow = typeof tierResults.$inferSelect;

function mapToOutfitResponse(request: OutfitRequestRow, result: OutfitResultRow, tiers: TierResultRow[]): LocalOutfitResponse {
  const rawResponse = (result.rawResponse ?? null) as RawResponseSnapshot | null;
  const rawRecommendationByTier = new Map(
    (rawResponse?.recommendations ?? [])
      .filter((r): r is { tier: OutfitTierSlug; sketchJobId?: string | null; fragranceRecommendations?: FragranceRecommendationDto[]; closetItemIds?: string[]; framework?: OutfitFrameworkDto } => Boolean(r.tier))
      .map((r) => [r.tier, r] as const),
  );

  return {
    requestId: request.id,
    status: 'completed',
    generatedAt: result.generatedAt.toISOString(),
    input: {
      anchorItems: rawResponse?.input?.anchorItems ?? [{ description: request.anchorItemDescription, imagePath: request.anchorImagePath ?? undefined }],
      anchorItemDescription: rawResponse?.input?.anchorItemDescription ?? request.anchorItemDescription,
      vibeKeywords: rawResponse?.input?.vibeKeywords,
      anchorImagePath: request.anchorImagePath ?? null,
      photoPending: request.photoPending,
      selectedTiers: request.selectedTiers as OutfitTierSlug[],
      weatherContext: request.weatherContext ?? null,
      manualSeason: rawResponse?.input?.manualSeason ?? null,
      hemisphere: rawResponse?.input?.hemisphere,
      region: rawResponse?.input?.region,
      includeBag: rawResponse?.input?.includeBag,
      includeHat: rawResponse?.input?.includeHat,
      closetOnly: rawResponse?.input?.closetOnly,
      collectionId: rawResponse?.input?.collectionId ?? null,
      anchorOutsideCollection: rawResponse?.input?.anchorOutsideCollection ?? false,
      additionalDetails: rawResponse?.input?.additionalDetails,
      trendiness: rawResponse?.input?.trendiness,
      fragranceVariety: rawResponse?.input?.fragranceVariety,
      stylistId: rawResponse?.input?.stylistId,
    },
    recommendations: tiers.map((tier) => ({
      tier: tier.tier as OutfitTierSlug,
      title: tier.title,
      anchorItem: tier.anchorItem,
      keyPieces: (tier.keyPieces as unknown[]).map(deserializePiece),
      shoes: (tier.shoes as unknown[]).map(deserializePiece),
      accessories: (tier.accessories as unknown[]).map(deserializePiece),
      fitNotes: tier.fitNotes as string[],
      whyItWorks: tier.whyItWorks,
      stylingDirection: tier.stylingDirection,
      detailNotes: tier.detailNotes as string[],
      sketchStatus: (tier.sketchStatus === 'ready' || tier.sketchStatus === 'failed' ? tier.sketchStatus : 'pending'),
      sketchImagePath: tier.sketchImagePath ?? null,
      sketchErrorCode: tier.sketchErrorCode ?? null,
      sketchErrorMessage: tier.sketchErrorMessage ?? null,
      sketchJobId: rawRecommendationByTier.get(tier.tier as OutfitTierSlug)?.sketchJobId ?? null,
      variantIndex: tier.variantIndex,
      closetItemIds: rawRecommendationByTier.get(tier.tier as OutfitTierSlug)?.closetItemIds,
      framework: rawRecommendationByTier.get(tier.tier as OutfitTierSlug)?.framework,
      fragranceRecommendations: rawRecommendationByTier.get(tier.tier as OutfitTierSlug)?.fragranceRecommendations ?? [],
    })),
  };
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * ADDITIVE per-tier upsert — see header comment. `response.recommendations`
 * only needs to contain the tier(s) actually generated by this call; any
 * other tier already persisted under this requestId is left untouched.
 */
export async function upsertGeneratedOutfit(response: LocalOutfitResponse, database: AnyVestureDb): Promise<void> {
  const now = new Date();

  const rawSnapshot: RawResponseSnapshot = {
    input: {
      anchorItems: response.input.anchorItems,
      anchorItemDescription: response.input.anchorItemDescription,
      vibeKeywords: response.input.vibeKeywords,
      photoPending: response.input.photoPending,
      selectedTiers: response.input.selectedTiers,
      manualSeason: response.input.manualSeason,
      hemisphere: response.input.hemisphere,
      region: response.input.region,
      includeBag: response.input.includeBag,
      includeHat: response.input.includeHat,
      closetOnly: response.input.closetOnly,
      collectionId: response.input.collectionId ?? null,
      anchorOutsideCollection: response.input.anchorOutsideCollection ?? false,
      additionalDetails: response.input.additionalDetails,
      trendiness: response.input.trendiness,
      fragranceVariety: response.input.fragranceVariety,
      stylistId: response.input.stylistId,
    },
    recommendations: response.recommendations.map((r) => ({ tier: r.tier, sketchJobId: r.sketchJobId ?? null, fragranceRecommendations: r.fragranceRecommendations, closetItemIds: r.closetItemIds, framework: r.framework })),
  };

  const existingRequest = await database.select().from(outfitRequests).where(eq(outfitRequests.id, response.requestId)).limit(1);

  if (existingRequest.length > 0) {
    await database
      .update(outfitRequests)
      .set({
        anchorItemDescription: response.input.anchorItemDescription,
        anchorImagePath: response.input.anchorImagePath,
        photoPending: response.input.photoPending,
        selectedTiers: response.input.selectedTiers,
        weatherContext: response.input.weatherContext ?? null,
        status: response.status,
        updatedAt: now,
      })
      .where(eq(outfitRequests.id, response.requestId));
  } else {
    await database.insert(outfitRequests).values({
      id: response.requestId,
      anchorItemDescription: response.input.anchorItemDescription,
      anchorImagePath: response.input.anchorImagePath,
      photoPending: response.input.photoPending,
      selectedTiers: response.input.selectedTiers,
      weatherContext: response.input.weatherContext ?? null,
      status: response.status,
      createdAt: now,
      updatedAt: now,
    });
  }

  const existingResult = await database.select().from(outfitResults).where(eq(outfitResults.requestId, response.requestId)).limit(1);
  let outfitResultId: string;

  if (existingResult.length > 0) {
    outfitResultId = existingResult[0]!.id;
    // Merge the new snapshot's fragranceRecommendations into whatever was
    // already stored for OTHER tiers, so a single-tier generateOnlyTier
    // call doesn't wipe a sibling tier's fragrance picks out of rawResponse.
    const existingSnapshot = (existingResult[0]!.rawResponse ?? null) as RawResponseSnapshot | null;
    const mergedRecommendations = new Map(
      (existingSnapshot?.recommendations ?? []).map((r) => [r.tier, r] as const),
    );
    for (const r of rawSnapshot.recommendations ?? []) {
      if (r.tier) mergedRecommendations.set(r.tier, r);
    }
    await database
      .update(outfitResults)
      .set({
        status: response.status,
        rawResponse: { ...rawSnapshot, recommendations: [...mergedRecommendations.values()] },
        generatedAt: new Date(response.generatedAt),
        updatedAt: now,
      })
      .where(eq(outfitResults.id, outfitResultId));
  } else {
    const inserted = await database
      .insert(outfitResults)
      .values({
        id: response.requestId, // 1:1 with the request; reusing requestId as the result's own id keeps this simple and stable across re-upserts
        requestId: response.requestId,
        status: response.status,
        rawResponse: rawSnapshot,
        generatedAt: new Date(response.generatedAt),
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    outfitResultId = inserted[0]!.id;
  }

  for (const recommendation of response.recommendations) {
    const values = {
      outfitResultId,
      tier: recommendation.tier,
      title: recommendation.title,
      anchorItem: recommendation.anchorItem,
      keyPieces: recommendation.keyPieces.map(serializePiece),
      shoes: recommendation.shoes.map(serializePiece),
      accessories: recommendation.accessories.map(serializePiece),
      fitNotes: recommendation.fitNotes,
      whyItWorks: recommendation.whyItWorks,
      stylingDirection: recommendation.stylingDirection,
      detailNotes: recommendation.detailNotes,
      sketchStatus: recommendation.sketchStatus,
      sketchImagePath: recommendation.sketchImagePath,
      sketchErrorCode: recommendation.sketchErrorCode ?? null,
      sketchErrorMessage: recommendation.sketchErrorMessage ?? null,
      variantIndex: recommendation.variantIndex,
      updatedAt: now,
    };

    await database
      .insert(tierResults)
      .values({ id: `${outfitResultId}:${recommendation.tier}`, createdAt: now, ...values })
      .onConflictDoUpdate({ target: [tierResults.outfitResultId, tierResults.tier], set: values });
  }
}

export async function findGeneratedOutfit(requestId: string, database: AnyVestureDb): Promise<LocalOutfitResponse | null> {
  const requestRows = await database.select().from(outfitRequests).where(eq(outfitRequests.id, requestId)).limit(1);
  const request = requestRows[0];
  if (!request) return null;

  const resultRows = await database.select().from(outfitResults).where(eq(outfitResults.requestId, requestId)).limit(1);
  const result = resultRows[0];
  if (!result) return null;

  const tiers = await database.select().from(tierResults).where(eq(tierResults.outfitResultId, result.id));
  return mapToOutfitResponse(request, result, tiers);
}

export async function findOutfitHistory(
  { page, limit }: { page: number; limit: number },
  database: AnyVestureDb,
): Promise<{ items: LocalOutfitResponse[]; total: number }> {
  const [countRow] = await database.select({ count: sql<number>`count(*)` }).from(outfitResults);
  const total = countRow?.count ?? 0;

  const resultRows = await database
    .select()
    .from(outfitResults)
    .orderBy(desc(outfitResults.generatedAt))
    .limit(limit)
    .offset((page - 1) * limit);

  const items: LocalOutfitResponse[] = [];
  for (const result of resultRows) {
    const requestRows = await database.select().from(outfitRequests).where(eq(outfitRequests.id, result.requestId)).limit(1);
    const request = requestRows[0];
    if (!request) continue;
    const tiers = await database.select().from(tierResults).where(eq(tierResults.outfitResultId, result.id));
    items.push(mapToOutfitResponse(request, result, tiers));
  }

  return { items, total };
}

export async function deleteOutfit(requestId: string, database: AnyVestureDb): Promise<boolean> {
  const rows = await database.delete(outfitRequests).where(eq(outfitRequests.id, requestId)).returning({ id: outfitRequests.id });
  return rows.length > 0;
}

/** requestIds beyond the most recent `keep`, oldest first. */
export async function findHistoryRequestIdsBeyondLimit(keep: number, database: AnyVestureDb): Promise<string[]> {
  // SQLite requires LIMIT whenever OFFSET is used -- ordering newest-first
  // then slicing in JS avoids needing a second COUNT(*) just to compute a
  // LIMIT of "everything after `keep`".
  const rows = await database
    .select({ requestId: outfitResults.requestId })
    .from(outfitResults)
    .orderBy(desc(outfitResults.generatedAt));
  return rows.slice(keep).map((row) => row.requestId);
}

/**
 * Of the given requestIds, which are referenced by a currently-saved
 * favourite or week-plan entry — a real join against savedOutfits/
 * weekPlanItems (both already exist on-device), unlike the backend's raw-SQL
 * workaround for a Supabase-managed table this same connection couldn't
 * otherwise reach. No equivalent failure mode to guard against here.
 */
export async function findProtectedRequestIds(requestIds: string[], database: AnyVestureDb): Promise<Set<string>> {
  if (requestIds.length === 0) return new Set();
  const [favourites, weekPlan] = await Promise.all([
    database.select({ requestId: savedOutfits.requestId }).from(savedOutfits).where(inArray(savedOutfits.requestId, requestIds)),
    database.select({ requestId: weekPlanItems.requestId }).from(weekPlanItems).where(inArray(weekPlanItems.requestId, requestIds)),
  ]);
  return new Set([...favourites.map((r) => r.requestId), ...weekPlan.map((r) => r.requestId)]);
}

export async function deleteOutfitsByRequestIds(requestIds: string[], database: AnyVestureDb): Promise<number> {
  if (requestIds.length === 0) return 0;
  const rows = await database.delete(outfitRequests).where(inArray(outfitRequests.id, requestIds)).returning({ id: outfitRequests.id });
  return rows.length;
}

export async function updateTierSketch(
  requestId: string,
  tier: OutfitTierSlug,
  input: {
    sketchStatus: 'pending' | 'ready' | 'failed';
    sketchImagePath: string | null;
    sketchErrorCode?: string | null;
    sketchErrorMessage?: string | null;
  },
  database: AnyVestureDb,
): Promise<void> {
  const resultRows = await database.select().from(outfitResults).where(eq(outfitResults.requestId, requestId)).limit(1);
  const result = resultRows[0];
  if (!result) return;

  await database
    .update(tierResults)
    .set({
      sketchStatus: input.sketchStatus,
      sketchImagePath: input.sketchImagePath,
      sketchErrorCode: input.sketchErrorCode ?? null,
      sketchErrorMessage: input.sketchErrorMessage ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(tierResults.outfitResultId, result.id), eq(tierResults.tier, tier)));
}
