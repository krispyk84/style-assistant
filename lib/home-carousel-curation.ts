// Home carousel curation — Project Swiss Package 06 (#15, #2).
//
// The curated (no-plan) carousel used to be a straight top-5 by relevance
// score, so a closet with several near-identical saved looks (Round 2: four
// of five slides were "short jacket, simple top, jeans, casual footwear")
// filled every slot with the same formula. This re-ranks the EXISTING pool
// only — no generation, no regeneration, no change to which looks exist or
// to the recommendation engine — by greedy maximal-marginal-relevance:
//
//   pick the candidate with the best
//     relevance + recency − similarity-to-already-picked − same-tier-penalty
//   then repeat.
//
// - Relevance is the caller's existing score (ready-sketch bonus,
//   per-day formality, weather match) — unchanged, so a ready illustration
//   still always beats a pending/failed one (the bonus dwarfs every other
//   term) and the most relevant look still leads.
// - Similarity is the overlap of garment GROUPS (lib/closet-match-scoring.ts's
//   extractGarmentGroup — the closet-matching engine's own taxonomy, the same
//   precedent lib/garment-illustration.ts set; never a second classifier).
// - Recency (#2) is a small tie-breaking preference for newer saves: newer
//   looks are the ones rendered by the personalized identity pipeline,
//   older ones are more often the historical headless illustration. No data
//   field records "personalized", so this is a preference by save date only
//   — never a claim about any individual image, and never a filter.
//
// Pure (no React Native, no lib/db) so the ordering is unit-tested.

import { extractGarmentGroup } from '@/lib/closet-match-scoring';
import { normalizePiece, type LookRecommendation, type LookTierSlug } from '@/types/look-request';

export type CurationCandidate = {
  id: string;
  /** The caller's existing relevance score. */
  relevance: number;
  tier: LookTierSlug;
  /** ISO timestamp of the save — the recency signal. Null when unknown (no bonus). */
  savedAt: string | null;
  /** Identical artwork is never shown twice. */
  sketchImageUrl: string | null;
  recommendation: LookRecommendation;
};

/** Weight of full garment-group overlap with an already-picked slide. Larger than one formality step (2) so a near-duplicate yields its slot to a distinct, slightly less relevant look, but smaller than the ready-sketch bonus. */
export const SIMILARITY_WEIGHT = 3;
/** Mild nudge against repeating the same formality tier. */
export const SAME_TIER_PENALTY = 0.5;
/** The newest save earns this much; the oldest earns 0; linear in save time between. */
export const RECENCY_WEIGHT = 1;

/** The look's garment groups (starting piece, key pieces, shoes) — its "formula". */
export function garmentSignature(recommendation: LookRecommendation): Set<string> {
  const texts = [
    recommendation.anchorItem,
    // Defensive: a stored row may predate a field — never let one take the Home hero down.
    ...[...(recommendation.keyPieces ?? []), ...(recommendation.shoes ?? [])].map((piece) => {
      const normalized = normalizePiece(piece);
      return [normalized.metadata?.category, normalized.display_name].filter(Boolean).join(' ');
    }),
  ];
  const groups = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    const group = extractGarmentGroup(text);
    if (group) groups.add(group);
  }
  return groups;
}

export function signatureSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const group of a) if (b.has(group)) shared += 1;
  return shared / (a.size + b.size - shared);
}

export function curateHomeCarousel<T extends CurationCandidate>(candidates: readonly T[], limit: number): T[] {
  // Identical artwork collapses to its most relevant record.
  const seenArtwork = new Set<string>();
  const pool = [...candidates]
    // Relevance first; id as a stable tie-break so the result never depends on storage order.
    .sort((a, b) => b.relevance - a.relevance || a.id.localeCompare(b.id))
    .filter((candidate) => {
      if (!candidate.sketchImageUrl) return true;
      if (seenArtwork.has(candidate.sketchImageUrl)) return false;
      seenArtwork.add(candidate.sketchImageUrl);
      return true;
    });

  // Normalised by timestamp (newest = RECENCY_WEIGHT, oldest = 0), so two
  // looks saved at the same moment earn the same bonus.
  const savedTimes = new Map<string, number>();
  for (const candidate of pool) {
    const time = candidate.savedAt ? Date.parse(candidate.savedAt) : Number.NaN;
    if (!Number.isNaN(time)) savedTimes.set(candidate.id, time);
  }
  const times = [...savedTimes.values()];
  const newest = Math.max(...times);
  const oldest = Math.min(...times);
  const recency = new Map<string, number>(
    [...savedTimes].map(([id, time]) => [id, newest > oldest ? (RECENCY_WEIGHT * (time - oldest)) / (newest - oldest) : 0]),
  );
  const signatures = new Map(pool.map((candidate) => [candidate.id, garmentSignature(candidate.recommendation)]));

  const picked: T[] = [];
  const remaining = [...pool];
  while (picked.length < limit && remaining.length > 0) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    remaining.forEach((candidate, index) => {
      const signature = signatures.get(candidate.id)!;
      const maxSimilarity = picked.reduce((max, chosen) => Math.max(max, signatureSimilarity(signature, signatures.get(chosen.id)!)), 0);
      const tierRepeat = picked.some((chosen) => chosen.tier === candidate.tier) ? SAME_TIER_PENALTY : 0;
      const score = candidate.relevance + (recency.get(candidate.id) ?? 0) - SIMILARITY_WEIGHT * maxSimilarity - tierRepeat;
      // Strict ">" keeps the pool's (relevance, id) order as the tie-break — deterministic.
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    });
    picked.push(remaining.splice(bestIndex, 1)[0]!);
  }
  return picked;
}
