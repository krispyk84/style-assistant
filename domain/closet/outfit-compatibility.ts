// Deterministic torso-layer compatibility — the backstop for a prose rule
// (closet-outfits.prompts.ts / trips.prompts.ts / base-stylist-rules.ts's
// neck-treatment conflict rule) that already told the model not to stack a
// closed-neck piece with a collared one, and was ignored anyway: a real,
// reported bug layered a short-sleeve knit polo over a long-sleeve
// turtleneck in a "Build from closet" outfit. Prompt text alone is not
// reliable enforcement for a hard constraint — this module is the code-
// level check that runs after the model's choice, not another prompt
// adjustment.
//
// Pure, zero-dependency logic (no LLM call, no RN/React) so both the
// slot-structured closet-only pipelines (real ClosetItem category data
// available) and the free-text AI-anchor pipeline (no category at all —
// Style a Piece / Ask a Stylist / tier regeneration) can share one
// implementation: category is used when a caller has it, and every check
// falls back to keyword matching on the piece's own descriptive text
// otherwise. Deliberately narrow in scope (see CLAUDE.md's "don't build an
// unnecessarily complicated rules engine") — it checks neckline/collar
// competition and redundant stacked knitwear, not fit, bulk, or any other
// dimension with no reliable signal in the data.

export type CompatibilityPiece = {
  /** Stable key for this piece within the outfit — a closetItemId, or a synthetic key for a text-only piece. */
  id: string;
  /** The piece's full descriptive text (a title, or an AI-written piece description). */
  text: string;
  /** Canonical garment group (closet-taxonomy.ts's resolveGarmentGroup result), when a real ClosetItem backs this piece. */
  category?: string;
  /** False for an explicit starting piece, an anchor, or a structurally required slot — never auto-dropped. */
  removable: boolean;
};

export type CompatibilityReconciliation = {
  /** Ids dropped to resolve a conflict, in drop order. */
  droppedIds: string[];
  /** The dropped pieces' own text, for amending AI-written styling commentary (mirrors amendWhyItWorksForItemChange's existing pattern). */
  droppedTitles: string[];
  /** True when a conflict remains with no safe (removable) piece on either side — the caller should reject the whole outfit rather than guess. */
  unresolved: boolean;
};

// A structured, tailored layer (blazer, suit jacket, coat, overcoat) is
// always a legitimate layer over anything underneath — "knit polo +
// blazer" and "turtleneck + blazer + overcoat" are both explicitly
// legitimate combinations. Only "soft" tops/layers (shirts, polos, tees,
// knitwear, cardigans, hoodies, overshirts, vests) participate in the
// neck/collar and duplicate-knitwear checks below.
const STRUCTURED_CATEGORIES = new Set(['blazer', 'suit', 'jacket', 'coat']);
const STRUCTURED_KEYWORDS = [
  'blazer', 'sport coat', 'sport jacket', 'sportcoat', 'suit jacket',
  'overcoat', 'trench coat', 'parka', 'bomber', 'windbreaker', 'raincoat',
];

const CLOSED_NECK_KEYWORDS = ['turtleneck', 'turtle neck', 'mock neck', 'mock-neck', 'mockneck', 'roll neck', 'roll-neck', 'rollneck'];
const COLLARED_KEYWORDS = ['collar', 'button-up', 'button-down', 'oxford', 'polo'];
const COLLARED_CATEGORIES = new Set(['polo', 'shirt']);
const KNIT_SWEATER_KEYWORDS = ['sweater', 'jumper', 'pullover'];
const KNIT_SWEATER_CATEGORIES = new Set(['knitwear']);

function textIncludesAny(text: string, keywords: readonly string[]): boolean {
  const lower = text.toLowerCase();
  return keywords.some((keyword) => lower.includes(keyword));
}

function isStructuredLayer(piece: CompatibilityPiece): boolean {
  if (piece.category && STRUCTURED_CATEGORIES.has(piece.category)) return true;
  return textIncludesAny(piece.text, STRUCTURED_KEYWORDS);
}

function isClosedNeck(piece: CompatibilityPiece): boolean {
  return textIncludesAny(piece.text, CLOSED_NECK_KEYWORDS);
}

function isCollared(piece: CompatibilityPiece): boolean {
  if (piece.category && COLLARED_CATEGORIES.has(piece.category)) return true;
  return textIncludesAny(piece.text, COLLARED_KEYWORDS);
}

function isKnitSweater(piece: CompatibilityPiece): boolean {
  if (piece.category && KNIT_SWEATER_CATEGORIES.has(piece.category)) return true;
  return textIncludesAny(piece.text, KNIT_SWEATER_KEYWORDS);
}

type Conflict = { reason: string; a: CompatibilityPiece; b: CompatibilityPiece };

// A single pass over the current piece set — returns the first conflict
// found, or null when the soft-layer subset is internally compatible.
function findConflict(pieces: readonly CompatibilityPiece[]): Conflict | null {
  const softLayers = pieces.filter((p) => !isStructuredLayer(p));

  const closedNeck = softLayers.filter(isClosedNeck);
  if (closedNeck.length > 1) {
    return {
      reason: `${closedNeck[0]!.text} and ${closedNeck[1]!.text} are both closed-neck pieces worn together`,
      a: closedNeck[0]!,
      b: closedNeck[1]!,
    };
  }
  if (closedNeck.length === 1) {
    const competingCollar = softLayers.find((p) => p.id !== closedNeck[0]!.id && isCollared(p));
    if (competingCollar) {
      return {
        reason: `${closedNeck[0]!.text} (closed neck) is worn with ${competingCollar.text} (collared) — a competing neck treatment`,
        a: closedNeck[0]!,
        b: competingCollar,
      };
    }
  }

  const sweaters = softLayers.filter(isKnitSweater);
  if (sweaters.length > 1) {
    return {
      reason: `${sweaters[0]!.text} and ${sweaters[1]!.text} are both knitwear worn as stacked torso layers`,
      a: sweaters[0]!,
      b: sweaters[1]!,
    };
  }

  return null;
}

function pickDropId(a: CompatibilityPiece, b: CompatibilityPiece): string | undefined {
  if (a.removable && b.removable) return b.id; // no strong preference between two removable pieces — drop the later one, deterministically
  if (a.removable) return a.id;
  if (b.removable) return b.id;
  return undefined; // neither side is safe to drop
}

/**
 * Reconciles a torso-layer piece list against the checks above, dropping a
 * removable piece to resolve each conflict found, bounded to avoid any risk
 * of looping — in practice at most two or three independent conflicts can
 * ever coexist in a 3-4 piece torso composition. Returns `unresolved: true`
 * when a conflict remains with no removable piece on either side (an
 * explicit starting piece or a structurally required slot is one half of
 * the conflict) — the caller should reject the whole outfit rather than
 * guess at a substitution.
 */
export function reconcileOutfitCompatibility(pieces: readonly CompatibilityPiece[]): CompatibilityReconciliation {
  let kept = [...pieces];
  const droppedIds: string[] = [];
  const droppedTitles: string[] = [];

  for (let i = 0; i < 4; i++) {
    const conflict = findConflict(kept);
    if (!conflict) return { droppedIds, droppedTitles, unresolved: false };

    const dropId = pickDropId(conflict.a, conflict.b);
    if (!dropId) return { droppedIds, droppedTitles, unresolved: true };

    const dropped = kept.find((p) => p.id === dropId)!;
    droppedIds.push(dropped.id);
    droppedTitles.push(dropped.text);
    kept = kept.filter((p) => p.id !== dropId);
  }

  // Exhausted the iteration bound without reaching a clean state — treat as
  // unresolved rather than silently shipping a composition never fully checked.
  return { droppedIds, droppedTitles, unresolved: findConflict(kept) !== null };
}
