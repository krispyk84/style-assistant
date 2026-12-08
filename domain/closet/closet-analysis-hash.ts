// ── Wardrobe intelligence: fingerprints (WP1b, Dec 2026) ─────────────────────
// Three separate fingerprints, one per computational layer — a change in one
// layer must not silently stale (or fail to stale) another:
//  - inventory fingerprint: the closet's composition (backend-compatible
//    computeClosetHash) — what the score and the interpretation were computed
//    against. Stored as closet_hash on the snapshot.
//  - score fingerprint: ONLY the attributes the scoring methodology consumes
//    + the scoring config version + the eligibility rules. A garment
//    photograph change must not move a metadata-based score, so photo paths
//    are deliberately absent from this projection.
//  - interpretation fingerprint: inventory fingerprint + prompt version +
//    stylist-definitions version + preferences hash + scoring breakdown as
//    read-only context. Changing preferences stales the AI insights
//    independently of the score; changing a photo stales nothing.
//
// SHA-256 here is a pure-TypeScript implementation (FIPS 180-4) — the
// on-device runtime has no Node crypto and no expo-crypto. It is verified
// against Node's crypto in the test suite (including unicode and multi-block
// inputs). The backend keeps its own node:crypto copy (its characterization
// test pins it there); this domain copy is an addition for the local module,
// not a refactor of the backend — note the duplication for a future
// unification pass.

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

const SHA256_K: number[] = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/** SHA-256 hex digest of a UTF-8 string. */
export function sha256Hex(input: string): string {
  // UTF-8 encode without TextEncoder (not guaranteed on every RN runtime).
  const ascii = unescape(encodeURIComponent(input));
  const bytes: number[] = [];
  for (let i = 0; i < ascii.length; i++) bytes.push(ascii.charCodeAt(i));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const high = Math.floor(bitLen / 0x100000000);
  const low = bitLen >>> 0;
  bytes.push(
    (high >>> 24) & 0xff, (high >>> 16) & 0xff, (high >>> 8) & 0xff, high & 0xff,
    (low >>> 24) & 0xff, (low >>> 16) & 0xff, (low >>> 8) & 0xff, low & 0xff,
  );

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Array<number>(64);
  for (let block = 0; block < bytes.length; block += 64) {
    for (let t = 0; t < 16; t++) {
      w[t] = ((bytes[block + t * 4]! << 24) | (bytes[block + t * 4 + 1]! << 16) | (bytes[block + t * 4 + 2]! << 8) | bytes[block + t * 4 + 3]!) | 0;
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15]!, 7) ^ rotr(w[t - 15]!, 18) ^ (w[t - 15]! >>> 3);
      const s1 = rotr(w[t - 2]!, 17) ^ rotr(w[t - 2]!, 19) ^ (w[t - 2]! >>> 10);
      w[t] = (w[t - 16]! + s0 + w[t - 7]! + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let t = 0; t < 64; t++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[t]! + w[t]!) | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) | 0;
      h = g; g = f; f = e; e = (d + temp1) | 0; d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return hex(h0) + hex(h1) + hex(h2) + hex(h3) + hex(h4) + hex(h5) + hex(h6) + hex(h7);
}

// ── Inventory fingerprint (backend-compatible) ────────────────────────────────

export type ClosetItemForHash = {
  title: string;
  category: string;
  subcategory?: string | null;
  colorFamily?: string | null;
  formality?: string | null;
  silhouette?: string | null;
  season?: string | null;
  material?: string | null;
  pattern?: string | null;
};

/**
 * Stable hash of the closet composition. Two runs against the same set of
 * items produce the same hash regardless of order. Includes fields that
 * meaningfully change the analysis (category, color family, formality, etc.);
 * excludes ids and timestamps so they don't perturb the hash. Verbatim port
 * of backend/src/modules/closet/closet-wardrobe-analysis.service.ts's
 * computeClosetHash (node:crypto replaced with the pure-TS sha256Hex above).
 */
export function computeClosetHash(items: ClosetItemForHash[]): string {
  const projection = items.map((item) => ({
    t: item.title.trim().toLowerCase(),
    c: item.category,
    s: item.subcategory ?? null,
    cf: item.colorFamily ?? null,
    f: item.formality ?? null,
    sil: item.silhouette ?? null,
    se: item.season ?? null,
    m: item.material ?? null,
    p: item.pattern ?? null,
  }));
  projection.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return sha256Hex(JSON.stringify(projection)).slice(0, 24);
}

/**
 * Sorted "category|name" strings used for the delta summary — diffing two
 * arrays of these tells us which items were added or removed since the last
 * analysis without re-fetching old item rows. Verbatim port of the backend.
 */
export function buildItemSignatures(items: ClosetItemForHash[]): string[] {
  const sigs = items.map((item) => `${item.category}|${item.title.trim()}`);
  sigs.sort((a, b) => a.localeCompare(b));
  return sigs;
}

export type DeltaBuilderInput = {
  previous: { totalScore: number; itemSignatures: string[] } | null;
  currentTotalScore: number;
  currentItemSignatures: string[];
  currentItemCount: number;
  usedCache: boolean;
};

export type DeltaSummary = {
  direction: 'first' | 'same' | 'up' | 'down';
  points: number;
  previous_score: number | null;
  summary: string;
};

/**
 * Delta vs the previous persisted snapshot. Verbatim port of the backend's
 * buildDelta (same wording, same direction/points semantics) so the local
 * analysis history reads identically to the old backend one.
 */
export function buildDelta(input: DeltaBuilderInput): DeltaSummary {
  const { previous, currentTotalScore, currentItemSignatures, currentItemCount, usedCache } = input;

  if (!previous) {
    return {
      direction: 'first',
      points: 0,
      previous_score: null,
      summary: 'First closet analysis — this becomes the baseline for future comparisons.',
    };
  }

  const diff = currentTotalScore - previous.totalScore;

  if (usedCache && diff === 0) {
    return {
      direction: 'same',
      points: 0,
      previous_score: previous.totalScore,
      summary: 'Your score is unchanged because your closet has not changed since the last analysis.',
    };
  }

  // Compute added / removed items from the signature diff.
  const prevSet = new Set(previous.itemSignatures);
  const currSet = new Set(currentItemSignatures);
  const added: string[] = [];
  const removed: string[] = [];
  for (const sig of currentItemSignatures) {
    if (!prevSet.has(sig)) added.push(sig);
  }
  for (const sig of previous.itemSignatures) {
    if (!currSet.has(sig)) removed.push(sig);
  }

  const addedNames = added.map((sig) => sig.split('|', 2)[1] ?? sig).slice(0, 3);
  const removedNames = removed.map((sig) => sig.split('|', 2)[1] ?? sig).slice(0, 3);

  const direction: DeltaSummary['direction'] = diff > 0 ? 'up' : diff < 0 ? 'down' : 'same';
  const verb = diff > 0 ? 'improved' : diff < 0 ? 'dropped' : 'is unchanged';
  const points = Math.abs(diff);
  const pointsClause = diff === 0 ? '' : ` by ${points} point${points === 1 ? '' : 's'}`;

  let reason: string;
  if (added.length > 0 && removed.length === 0) {
    const addedSummary = addedNames.join(', ');
    const more = added.length > addedNames.length ? ` and ${added.length - addedNames.length} more` : '';
    reason = `after adding ${added.length} item${added.length === 1 ? '' : 's'} (${addedSummary}${more}).`;
  } else if (removed.length > 0 && added.length === 0) {
    const removedSummary = removedNames.join(', ');
    const more = removed.length > removedNames.length ? ` and ${removed.length - removedNames.length} more` : '';
    reason = `after removing ${removed.length} item${removed.length === 1 ? '' : 's'} (${removedSummary}${more}).`;
  } else if (added.length > 0 && removed.length > 0) {
    reason = `after ${added.length} addition${added.length === 1 ? '' : 's'} and ${removed.length} removal${removed.length === 1 ? '' : 's'}.`;
  } else {
    // No item-level diff but score moved (or didn't) — usually unreachable when
    // usedCache is true, but reachable if metadata on existing items changed.
    reason = 'after updates to existing items.';
  }

  const summary = diff === 0
    ? `Your score is unchanged (${currentTotalScore}/100) ${reason}`
    : `Your score ${verb}${pointsClause} (${previous.totalScore} → ${currentTotalScore}) ${reason}`;

  return {
    direction,
    points,
    previous_score: previous.totalScore,
    summary,
  };
}

// ── Score fingerprint ─────────────────────────────────────────────────────────

/** The scoring methodology's version — bump when the engine, its config, or its eligibility rules change. */
export const SCORING_METHODOLOGY_VERSION = 'deterministic-1.0.0';

/** Categories that don't count toward the ≥10-eligible-items gate (mirrors the backend's ANALYSE_EXCLUDED_CATEGORIES). */
export const ANALYSIS_EXCLUDED_CATEGORIES: readonly string[] = [
  'Shoes', 'Sneakers', 'Loafers', 'Boots',
  'Belt', 'Bag', 'Watch', 'Scarf', 'Hat', 'Tie', 'Socks', 'Sunglasses',
];

/**
 * Fingerprint of everything the deterministic score depends on — and nothing
 * else. The scoring engine consumes ScoringClosetItem fields only (title,
 * category, subcategory, brand, primaryColor, colorFamily, material,
 * formality, silhouette, pattern, weight); item ids, timestamps, and photo
 * paths are absent, so re-creating an identical item or changing a garment
 * photograph cannot move the score. The config version and the eligibility
 * rules are part of the fingerprint so a methodology change invalidates
 * cached scores instead of silently reusing them.
 */
export function computeScoreFingerprint(
  items: (ClosetItemForHash & { brand?: string | null; primaryColor?: string | null; weight?: string | null })[],
  scoringConfigVersion: string,
): string {
  const projection = items.map((item) => ({
    t: item.title.trim().toLowerCase(),
    c: item.category,
    s: item.subcategory ?? null,
    b: item.brand ?? null,
    pc: item.primaryColor ?? null,
    cf: item.colorFamily ?? null,
    m: item.material ?? null,
    f: item.formality ?? null,
    sil: item.silhouette ?? null,
    p: item.pattern ?? null,
    w: item.weight ?? null,
  }));
  projection.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return sha256Hex(JSON.stringify({
    v: SCORING_METHODOLOGY_VERSION,
    config: scoringConfigVersion,
    excludedCategories: [...ANALYSIS_EXCLUDED_CATEGORIES].sort(),
    items: projection,
  })).slice(0, 24);
}

// ── Interpretation fingerprint ────────────────────────────────────────────────

/** Version of the Vittorio/Alessandra stylist definitions (lib/stylists.ts). Bump when a definition changes. */
export const STYLIST_DEFINITIONS_VERSION = 'stylist-definitions-v1';

/** Hash of the personal style preferences fed to the interpretation prompt (trendiness, remembered formality, closet-only). */
export function hashPreferences(preferences: {
  trendiness?: number;
  lastStylingFormality?: readonly string[];
  lastStylingClosetOnly?: boolean;
}): string {
  return sha256Hex(JSON.stringify({
    trendiness: preferences.trendiness ?? null,
    formality: [...(preferences.lastStylingFormality ?? [])].sort(),
    closetOnly: preferences.lastStylingClosetOnly ?? null,
  })).slice(0, 24);
}

/**
 * Fingerprint of everything one cached AI interpretation was computed
 * against: the inventory it read, the prompt version that shaped it, the
 * stylist definitions it spoke in, the preferences it was tuned to, and the
 * scoring breakdown it treated as read-only context. A stored interpretation
 * is fresh only while this fingerprint still matches the current one.
 */
export function computeInterpretationFingerprint(input: {
  inventoryHash: string;
  promptVersion: string;
  preferencesHash: string;
  scoreBreakdown: { totalScore: number; subScores: Record<string, number> };
}): string {
  return sha256Hex(JSON.stringify({
    inventory: input.inventoryHash,
    prompt: input.promptVersion,
    stylists: STYLIST_DEFINITIONS_VERSION,
    preferences: input.preferencesHash,
    breakdown: input.scoreBreakdown,
  })).slice(0, 24);
}
