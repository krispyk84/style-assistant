import { OutfitTier, Prisma } from '@prisma/client';

import { prisma } from '../../db/prisma.js';
import type { GenerateOutfitsRequest, OutfitPieceDto, OutfitResponse, OutfitTierSlug } from '../../contracts/outfits.contracts.js';

type WeatherContextValue = NonNullable<GenerateOutfitsRequest['weatherContext']>;

/** Serializes a structured piece to a JSON string for DB storage. */
function serializePiece(piece: OutfitPieceDto): string {
  return JSON.stringify(piece);
}

/** Deserializes a DB string back to OutfitPieceDto. Handles legacy plain strings. */
function deserializePiece(s: string): OutfitPieceDto {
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

function toPrismaTier(tier: OutfitTierSlug): OutfitTier {
  if (tier === 'business') return OutfitTier.BUSINESS;
  if (tier === 'smart-casual') return OutfitTier.SMART_CASUAL;
  return OutfitTier.CASUAL;
}

function toSlug(tier: OutfitTier): OutfitTierSlug {
  if (tier === OutfitTier.BUSINESS) return 'business';
  if (tier === OutfitTier.SMART_CASUAL) return 'smart-casual';
  return 'casual';
}

// ── Prisma payload shapes ─────────────────────────────────────────────────────
// Pin the include shape once so mapToOutfitResponse stays in sync with the queries.

const outfitResultInclude = {
  request: true,
  tierResults: { orderBy: { createdAt: 'asc' } },
} as const satisfies Prisma.OutfitResultInclude;

type OutfitResultWithRelations = Prisma.OutfitResultGetPayload<{ include: typeof outfitResultInclude }>;
type OutfitResultWithRequest = Omit<OutfitResultWithRelations, 'request'> & {
  request: NonNullable<OutfitResultWithRelations['request']>;
};

/**
 * Shape of the JSON we serialize into `outfitResult.rawResponse` — a slimmed
 * mirror of OutfitResponse so we can read back fields the relational columns
 * don't capture (anchorItems[], vibeKeywords).
 */
type RawResponseSnapshot = {
  input?: {
    anchorItems?: OutfitResponse['input']['anchorItems'];
    anchorItemDescription?: string;
    vibeKeywords?: string;
    additionalDetails?: string;
    includeBag?: boolean;
    includeHat?: boolean;
    manualSeason?: OutfitResponse['input']['manualSeason'];
    trendiness?: number;
    fragranceVariety?: number;
  };
  // fragranceRecommendations has no dedicated tierResult column (it's
  // additive, computed after everything else) — read back from the raw
  // snapshot like the input fields above, keyed by tier so it survives a
  // poll/history refetch instead of silently vanishing once the initial
  // in-memory generate() response is no longer what the client is holding.
  recommendations?: Array<{
    tier?: OutfitTierSlug;
    fragranceRecommendations?: OutfitResponse['recommendations'][number]['fragranceRecommendations'];
  }>;
};

/**
 * Maps a DB result row (with request + tierResults) to the OutfitResponse contract.
 * Extracted so both findGeneratedOutfit and findOutfitHistory can share the same mapping.
 */
function mapToOutfitResponse(result: OutfitResultWithRequest): OutfitResponse {
  const requestRecord = result.request;
  const tierResults = result.tierResults;
  const rawResponse = (result.rawResponse ?? null) as RawResponseSnapshot | null;
  const rawAnchorItems = Array.isArray(rawResponse?.input?.anchorItems) ? rawResponse.input.anchorItems : null;
  const rawFragranceByTier = new Map(
    (rawResponse?.recommendations ?? [])
      .filter((r): r is { tier: OutfitTierSlug; fragranceRecommendations?: OutfitResponse['recommendations'][number]['fragranceRecommendations'] } => Boolean(r.tier))
      .map((r) => [r.tier, r.fragranceRecommendations ?? []]),
  );

  return {
    requestId: result.requestId,
    status: 'completed',
    provider: result.provider === 'openai' ? 'openai' : 'mock',
    generatedAt: result.generatedAt.toISOString(),
    input: {
      anchorItems:
        rawAnchorItems ??
        [
          {
            description: requestRecord.anchorItemDescription,
            imageId: requestRecord.anchorImageId ?? undefined,
            imageUrl: requestRecord.anchorImageUrl ?? undefined,
          },
        ].filter((item) => item.description?.trim() || item.imageId || item.imageUrl),
      anchorItemDescription: rawResponse?.input?.anchorItemDescription ?? requestRecord.anchorItemDescription,
      vibeKeywords: rawResponse?.input?.vibeKeywords ?? undefined,
      anchorImageId: requestRecord.anchorImageId ?? null,
      anchorImageUrl: requestRecord.anchorImageUrl,
      photoPending: requestRecord.photoPending,
      selectedTiers: requestRecord.selectedTiers.map(toSlug),
      weatherContext: (requestRecord.weatherContext ?? null) as WeatherContextValue | null,
      additionalDetails: rawResponse?.input?.additionalDetails ?? undefined,
      includeBag: rawResponse?.input?.includeBag ?? undefined,
      includeHat: rawResponse?.input?.includeHat ?? undefined,
      manualSeason: rawResponse?.input?.manualSeason ?? undefined,
      trendiness: rawResponse?.input?.trendiness ?? undefined,
      fragranceVariety: rawResponse?.input?.fragranceVariety ?? undefined,
    },
    recommendations: tierResults.map((tier) => ({
      tier: toSlug(tier.tier),
      title: tier.title,
      anchorItem: tier.anchorItem,
      keyPieces: (tier.keyPieces as string[]).map(deserializePiece),
      shoes: (tier.shoes as string[]).map(deserializePiece),
      accessories: (tier.accessories as string[]).map(deserializePiece),
      fitNotes: tier.fitNotes as string[],
      whyItWorks: tier.whyItWorks,
      stylingDirection: tier.stylingDirection,
      detailNotes: tier.detailNotes as string[],
      sketchStatus:
        tier.sketchStatus === 'ready' || tier.sketchStatus === 'failed' ? tier.sketchStatus : 'pending',
      sketchImageUrl: tier.sketchImageUrl ?? null,
      sketchStorageKey: tier.sketchStorageKey ?? null,
      sketchMimeType: tier.sketchMimeType ?? null,
      // Deliberately NOT included: sketchImageData is the raw DB blob, only
      // ever needed by the dedicated sketch-image endpoint (getTierSketch).
      // Including it here used to leak the raw binary into every outfit
      // JSON response — serialized as a JSON number array it's ~3-4x the
      // actual image size, and the frontend blindly persists whatever it
      // receives when saving an outfit to favourites/week-plan, so this
      // alone bloated saved_outfits/week_plan rows to ~800KB+ each.
      variantIndex: tier.variantIndex,
      fragranceRecommendations: rawFragranceByTier.get(toSlug(tier.tier)) ?? [],
    })),
  };
}

function hasRequest(result: OutfitResultWithRelations): result is OutfitResultWithRequest {
  return result.request !== null;
}

export const outfitsRepository = {
  async upsertGeneratedOutfit(profileId: string | undefined, output: OutfitResponse, supabaseUserId?: string) {
    const result = await prisma.$transaction(async (tx) => {
      await tx.outfitRequest.upsert({
        where: { id: output.requestId },
        update: {
          profileId,
          supabaseUserId: supabaseUserId ?? null,
          anchorImageId: output.input.anchorImageId,
          anchorItemDescription: output.input.anchorItemDescription,
          anchorImageUrl: output.input.anchorImageUrl,
          photoPending: output.input.photoPending,
          selectedTiers: output.input.selectedTiers.map(toPrismaTier),
          weatherContext: output.input.weatherContext ?? Prisma.JsonNull,
          status: output.status,
        },
        create: {
          id: output.requestId,
          profileId,
          supabaseUserId: supabaseUserId ?? null,
          anchorImageId: output.input.anchorImageId,
          anchorItemDescription: output.input.anchorItemDescription,
          anchorImageUrl: output.input.anchorImageUrl,
          photoPending: output.input.photoPending,
          selectedTiers: output.input.selectedTiers.map(toPrismaTier),
          weatherContext: output.input.weatherContext ?? Prisma.JsonNull,
          status: output.status,
        },
      });

      const outfitResult = await tx.outfitResult.upsert({
        where: { requestId: output.requestId },
        update: {
          status: output.status,
          provider: output.provider,
          rawResponse: output as unknown as Prisma.JsonObject,
          generatedAt: new Date(output.generatedAt),
        },
        create: {
          requestId: output.requestId,
          status: output.status,
          provider: output.provider,
          rawResponse: output as unknown as Prisma.JsonObject,
          generatedAt: new Date(output.generatedAt),
        },
      });

      for (const recommendation of output.recommendations) {
        await tx.tierResult.upsert({
          where: {
            outfitResultId_tier: {
              outfitResultId: outfitResult.id,
              tier: toPrismaTier(recommendation.tier),
            },
          },
          update: {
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
            sketchImageUrl: recommendation.sketchImageUrl,
            sketchStorageKey: recommendation.sketchStorageKey,
            sketchMimeType: recommendation.sketchMimeType,
            ...(recommendation.sketchImageData ? { sketchImageData: recommendation.sketchImageData } : {}),
            variantIndex: recommendation.variantIndex,
          },
          create: {
            outfitResultId: outfitResult.id,
            tier: toPrismaTier(recommendation.tier),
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
            sketchImageUrl: recommendation.sketchImageUrl,
            sketchStorageKey: recommendation.sketchStorageKey,
            sketchMimeType: recommendation.sketchMimeType,
            ...(recommendation.sketchImageData ? { sketchImageData: recommendation.sketchImageData } : {}),
            variantIndex: recommendation.variantIndex,
          },
        });
      }

      return outfitResult.id;
    });

    return result;
  },

  async findGeneratedOutfit(requestId: string) {
    const result = await prisma.outfitResult.findUnique({
      where: { requestId },
      include: outfitResultInclude,
    });

    if (!result || !hasRequest(result)) {
      return null;
    }

    return mapToOutfitResponse(result);
  },

  async findOutfitHistory(
    supabaseUserId: string,
    { page, limit }: { page: number; limit: number },
  ): Promise<{ items: OutfitResponse[]; total: number }> {
    const where = { request: { supabaseUserId } };

    const [results, total] = await Promise.all([
      prisma.outfitResult.findMany({
        where,
        include: outfitResultInclude,
        orderBy: { generatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.outfitResult.count({ where }),
    ]);

    return {
      items: results.filter(hasRequest).map(mapToOutfitResponse),
      total,
    };
  },

  async deleteOutfit(requestId: string, supabaseUserId: string): Promise<boolean> {
    const request = await prisma.outfitRequest.findUnique({
      where: { id: requestId },
      select: { supabaseUserId: true },
    });
    // Only delete if the record belongs to this user (or has no user set — legacy rows)
    if (!request || (request.supabaseUserId !== null && request.supabaseUserId !== supabaseUserId)) {
      return false;
    }
    await prisma.outfitRequest.delete({ where: { id: requestId } });
    return true;
  },

  /**
   * Phase 01B (D1): owner lookup for the sketch endpoint's authorization
   * check. Returns null when no request exists; the caller maps that to 404.
   * A null supabaseUserId is a legacy ownerless row — the caller allows it
   * (see lib/ownership.ts), never reassigns it here.
   */
  async findOutfitRequestOwner(requestId: string): Promise<{ supabaseUserId: string | null } | null> {
    return prisma.outfitRequest.findUnique({
      where: { id: requestId },
      select: { supabaseUserId: true },
    });
  },

  /** requestIds for this user's history beyond the most recent `keep`, oldest first. */
  async findHistoryRequestIdsBeyondLimit(supabaseUserId: string, keep: number): Promise<string[]> {
    const rows = await prisma.outfitResult.findMany({
      where: { request: { supabaseUserId } },
      select: { requestId: true },
      orderBy: { generatedAt: 'desc' },
      skip: keep,
    });
    return rows.map((row) => row.requestId);
  },

  /**
   * Of the given requestIds, which are referenced by a currently-saved favourite
   * or week-plan entry — raw SQL because saved_outfits/week_plan are Supabase
   * client-managed tables with no Prisma model, but live in the same Postgres
   * database this connection already talks to.
   */
  async findProtectedRequestIds(requestIds: string[]): Promise<Set<string>> {
    if (requestIds.length === 0) return new Set();
    const rows = await prisma.$queryRaw<{ request_id: string }[]>`
      SELECT DISTINCT request_id FROM saved_outfits WHERE request_id IN (${Prisma.join(requestIds)})
      UNION
      SELECT DISTINCT request_id FROM week_plan WHERE request_id IN (${Prisma.join(requestIds)})
    `;
    return new Set(rows.map((row) => row.request_id));
  },

  async deleteOutfitsByRequestIds(requestIds: string[]): Promise<number> {
    if (requestIds.length === 0) return 0;
    const result = await prisma.outfitRequest.deleteMany({ where: { id: { in: requestIds } } });
    return result.count;
  },

  async updateTierSketch(
    requestId: string,
    tier: OutfitTierSlug,
    input: {
      sketchStatus: 'pending' | 'ready' | 'failed';
      sketchImageUrl: string | null;
      sketchStorageKey: string | null;
      sketchMimeType: string | null;
      sketchImageData?: Buffer | null;
      sketchErrorCode?: string | null;
      sketchErrorMessage?: string | null;
    }
  ) {
    const result = await prisma.outfitResult.findUnique({
      where: { requestId },
      select: { id: true },
    });

    if (!result) {
      return;
    }

    await prisma.tierResult.update({
      where: {
        outfitResultId_tier: {
          outfitResultId: result.id,
          tier: toPrismaTier(tier),
        },
      },
      data: {
        sketchStatus: input.sketchStatus,
        sketchImageUrl: input.sketchImageUrl,
        sketchStorageKey: input.sketchStorageKey,
        sketchMimeType: input.sketchMimeType,
        sketchErrorCode: input.sketchErrorCode ?? null,
        sketchErrorMessage: input.sketchErrorMessage ?? null,
        ...(input.sketchImageData !== undefined ? { sketchImageData: input.sketchImageData } : {}),
      },
    });
  },

  async findTierSketch(requestId: string, tier: OutfitTierSlug) {
    const result = await prisma.outfitResult.findUnique({
      where: { requestId },
      select: { id: true },
    });

    if (!result) {
      return null;
    }

    return prisma.tierResult.findUnique({
      where: {
        outfitResultId_tier: {
          outfitResultId: result.id,
          tier: toPrismaTier(tier),
        },
      },
      select: {
        sketchStatus: true,
        sketchImageUrl: true,
        sketchStorageKey: true,
        sketchMimeType: true,
        sketchImageData: true,
      },
    });
  },
};
