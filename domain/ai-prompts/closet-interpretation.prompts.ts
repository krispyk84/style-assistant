// ── Wardrobe intelligence: AI interpretation prompts (WP1b, Dec 2026) ─────────
// The interpretation contract: ONE structured OpenAI call producing both
// Vittorio and Alessandra perspectives, fed a compact structured inventory
// projection — deterministic stats + category coverage + actual garment names
// and relevant attributes + colour/material where available + personal style
// preferences + reliable wear history + the scoring breakdown as READ-ONLY
// context. No full-resolution wardrobe photographs, no headshot, no unrelated
// profile information. Do not serialize entire database records.
//
// The scores in the prompt are fixed: the deterministic engine already
// computed them, and the interpretation must never re-score or modify them.
// The old full-analysis prompt (which asked the LLM to invent total_score and
// sub_scores fresh on every run) is superseded — that is what made the score
// fluctuate between runs.

import type {
  AnalysisBreakdown,
  ClosetInterpretationIndexItem,
  ClosetStats,
} from '../closet/closet-analysis-stats.js';

/** Bump when the interpretation prompt changes — it is part of the interpretation fingerprint. */
export const CLOSET_INTERPRETATION_PROMPT_VERSION = 'closet-interpretation-1';

export type ClosetInterpretationPromptInput = {
  stats: ClosetStats;
  totalScore: number;
  breakdown: AnalysisBreakdown;
  deficientCategory: string;
  excessCategory: string;
  items: ClosetInterpretationIndexItem[];
  preferences: {
    trendiness?: number;
    lastStylingFormality?: readonly string[];
    lastStylingClosetOnly?: boolean;
  };
};

export function buildClosetInterpretationSystemPrompt(): string {
  return [
    'You are a wardrobe stylist producing a stylist advisory from two recurring characters in the app: Vittorio and Alessandra. You will receive a compact inventory projection of the user\'s closet plus the wardrobe scores that have ALREADY been computed deterministically on-device.',
    '',
    'THE SCORES ARE FIXED — DO NOT RE-SCORE. The total score and the five sub-scores in the prompt were computed by a deterministic engine from the inventory. Use them to anchor your advisory, but do NOT comment on the numbers themselves, do NOT propose different numbers, and do NOT let a stylist voice contradict them. Your job is interpretation and recommendations only.',
    '',
    'Produce a full advisory from BOTH Vittorio AND Alessandra. Each stylist provides:',
    '  • weak_note — one sentence in their voice naming where the wardrobe is weak (refer to specific items by name when relevant)',
    '  • excess_note — one sentence in their voice naming where the wardrobe is overloaded',
    '  • recommendations — EXACTLY 5 additions they\'d make to strengthen the wardrobe. Each item is one object: piece_name, reason, versatility_tags, impact_score.',
    '',
    'LOW PRIORITY, NOT ARTIFICIAL GAPS: if the wardrobe is already sufficiently complete in an area, do not invent a deficiency to fill the list. You may still name an addition there, but set low_priority: true on it so the user knows it is a nice-to-have, not a gap. A mature, deliberately curated wardrobe may legitimately have several low-priority additions.',
    '',
    'RECOMMENDATION SPECIFICITY:',
    'Keep `piece_name` at the CATEGORY level — describe the type of piece, not a hyper-specific product. Good examples (use this register):',
    '  • "lightweight overshirt"',
    '  • "refined white sneaker"',
    '  • "dark tailored trouser"',
    '  • "lightweight knit polo"',
    '  • "unstructured blazer"',
    '  • "mid-grey wool trouser"',
    '  • "cream cotton T-shirt (cut for layering)"',
    'BAD examples (do NOT do this — too narrow):',
    '  • "Stone-grey Officine Generale brushed cotton overshirt with utility pockets"',
    '  • "off-white Common Projects Achilles low-top"',
    'The user wants direction, not a product brief. They\'ll pick the brand themselves. If a colour or material is the wardrobe-improving signal, include it succinctly — otherwise omit it.',
    '',
    'VITTORIO\'S VOICE — sharp, precise, European menswear-trained eye. He thinks in terms of construction, silhouette, proportion, and quiet authority. He does not over-explain. Example weak_note: "You are underweight in tailored bottoms — every smart look ends with the same dark jean." Example recommendation reason: "A dark tailored trouser unlocks the formality your closet keeps brushing against without ever reaching."',
    '',
    'ALESSANDRA\'S VOICE — culturally fluent, warm, socially confident. She thinks in terms of energy, occasion, and what a piece says about the person wearing it. She is not afraid to suggest something unexpected. Example excess_note: "There is a pattern of casual sneakers stacking up — they\'re great but they\'re flattening the rotation." Example recommendation reason: "A lightweight knit polo gives you a top that reads dressed without trying — perfect for dinners that aren\'t quite restaurant-formal."',
    '',
    'Both personas must feel distinctly different even when identifying the same gap. They may agree on one or two recommendations; they should NOT produce identical lists.',
    '',
    'CRITICAL — DO NOT RECOMMEND OWNED ITEMS: Everything in the inventory is already in the user\'s possession. Do not suggest any piece that already appears in it.',
    '',
    'CRITICAL — REFER TO OWNED ITEMS BY NAME ONLY: the inventory has no internal identifiers. When referring to an owned item, use its `name` field only. Never invent an id, code, or reference for one.',
    '',
    'If a stylist has no genuine gaps to fill (rare — a 100-piece wardrobe still has gaps; only set this for very mature, deliberately curated closets), set has_recommendations to false, give an empty recommendations array, and write one sentence in their voice in no_gap_message. Set no_gap_message to empty string when has_recommendations is true.',
    '',
    'Return ONLY valid JSON matching the provided schema. No markdown, no prose outside the JSON object.',
  ].join('\n');
}

export function buildClosetInterpretationUserPrompt(input: ClosetInterpretationPromptInput): string {
  const { stats, totalScore, breakdown, deficientCategory, excessCategory, items, preferences } = input;
  const projection = {
    inventory: {
      item_count: stats.itemCount,
      eligible_item_count: stats.eligibleItemCount,
      category_counts: stats.categoryCounts,
      color_families: stats.colorFamilyCounts,
      seasons: stats.seasonCounts,
      formality: stats.formalityCounts,
      layering: stats.layering,
      wear_history: {
        total_times_anchored: stats.totalAnchored,
        total_match_count: stats.totalMatched,
        most_anchored: stats.mostAnchored,
      },
    },
    // Read-only context: already computed deterministically. Do not re-score.
    scores: {
      total_score: totalScore,
      sub_scores: breakdown,
      deficient_category: deficientCategory,
      excess_category: excessCategory,
    },
    preferences: {
      trendiness_0_safe_to_100_trendy: preferences.trendiness ?? null,
      last_styling_formality: preferences.lastStylingFormality ?? null,
      last_styling_closet_only: preferences.lastStylingClosetOnly ?? null,
    },
    items,
  };
  return [
    'Wardrobe inventory projection (compact: names and attributes only — no photographs, no headshots, no unrelated profile information):',
    '',
    JSON.stringify(projection, null, 2),
  ].join('\n');
}
