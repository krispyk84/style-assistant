// ── Generation sessions — relating History variants on real data (#59) ─────
//
// Project Swiss Package 04 (4.3). History flattens every generation request
// into one card per tier. Two relationships between cards are recorded by
// the data model itself, never inferred from titles:
//
//   1. Tier siblings — cards from one multi-tier request share the SAME
//      `requestId` (useHistoryData's `${requestId}:${tier}` card ids). They
//      are already told apart by the tier shown on every card.
//   2. Same-tier variations — a multi-look brief mints one request per look
//      with a code-owned suffix scheme: `<primary>`, `<primary>-v2`,
//      `<primary>-v3` (components/forms/createLookRequest-mappers.ts and
//      lib/look-route.ts's buildVariantRequestIds — the single source of
//      truth for that scheme). The suffix is the session identifier.
//
// Grouping by title similarity is deliberately NOT done anywhere — two
// similar titles from unrelated briefs are not variants of each other.

const VARIANT_SUFFIX = /^(.+)-v(\d+)$/;

export type GenerationSessionRef = {
  /** The primary request id shared by every variation of one brief. */
  sessionKey: string;
  /** 1 for the primary request, N for a `-vN` variation. */
  variationIndex: number;
};

export function parseGenerationSession(requestId: string): GenerationSessionRef {
  const match = requestId.match(VARIANT_SUFFIX);
  if (match) {
    const index = Number(match[2]);
    if (Number.isInteger(index) && index >= 2) {
      return { sessionKey: match[1]!, variationIndex: index };
    }
  }
  return { sessionKey: requestId, variationIndex: 1 };
}

/**
 * "Variation N" for every loaded card whose request belongs to a
 * multi-look brief, keyed by card id. The primary request is labelled
 * "Variation 1" only when at least one of its `-vN` siblings is loaded
 * (a lone request is not a variation of anything). No total is claimed
 * ("of 3"): History pages by request, so a brief's siblings can sit on a
 * page not yet loaded, and a count computed from loaded cards could be
 * wrong. The index itself comes from the request id, so it never is.
 */
export function buildVariationLabels(cards: readonly { id: string; requestId: string }[]): Map<string, string> {
  const sessions = new Map<string, Set<number>>();
  for (const card of cards) {
    const ref = parseGenerationSession(card.requestId);
    sessions.set(ref.sessionKey, (sessions.get(ref.sessionKey) ?? new Set()).add(ref.variationIndex));
  }

  const labels = new Map<string, string>();
  for (const card of cards) {
    const ref = parseGenerationSession(card.requestId);
    const indices = sessions.get(ref.sessionKey)!;
    const hasVariations = [...indices].some((index) => index >= 2);
    if (hasVariations) labels.set(card.id, `Variation ${ref.variationIndex}`);
  }
  return labels;
}
