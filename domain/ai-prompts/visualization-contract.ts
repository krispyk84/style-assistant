/**
 * The canonical visualization request contract (Phase 03).
 *
 * Every active generation workflow that produces an outfit illustration
 * must satisfy this contract — one request shape, three separated
 * responsibilities, no competing formats:
 *
 * - IDENTITY: the profile photograph determines WHO appears. It is an
 *   identity reference, not a style reference. When attached, the prompt
 *   must not also carry a generic-appearance fragment or a skin-tone
 *   negative that contradicts it (D13).
 * - GARMENT: the wardrobe determines WHAT that person is wearing. Pieces
 *   are the authoritative outfit composition — real wardrobe ids where
 *   the outfit came from the closet, never a paraphrase that adds pieces.
 * - COMPOSITION: exactly one subject, full figure, Vesture Editorial
 *   Realism presentation (the shared STYLE_PREAMBLE).
 *
 * The contract is a request-shape + prompt-text standard, not a new
 * generation stage: the three prompt builders (tier, closet-outfit, trip)
 * each build their request from it, and `validateVisualizationRequest` /
 * `validateSketchPromptText` are the pure checks callers and tests use to
 * prove a request satisfies it before it reaches the model. Request
 * correctness is not visual fidelity — a contract-valid request can still
 * produce a poor likeness, which only Karim can judge on his iPhone.
 *
 * KNOWN GAP (R4-W, Dec 2026 — recorded, not fixed here):
 * duplicate-garment assignment is NOT covered. VisualizationGarmentInput
 * carries closetItemId, but no validator rule inspects it — a request
 * listing the same closetItemId twice, or inventing pieces with no id,
 * passes validation. Covering it needs a new rule (uniqueness of
 * closetItemId + id-presence for closet-sourced outfits), not just wiring.
 * The actual duplicate-assignment protection lives elsewhere (per-tier
 * closetItemIds persistence, direct-id-first display resolution).
 */

// ── Request shape ────────────────────────────────────────────────────────────

export type VisualizationFeature = 'outfit-sketch' | 'trip-sketch' | 'closet-sketch';

export type VisualizationIdentityInput = {
  /**
   * The identity-reference image: a `data:` URI (on-device) or an `https:`
   * URL (backend), or null when no photo exists. Only `data:`/`https:` are
   * attachable — the client silently drops anything else (D11).
   */
  referenceImageUrl: string | null;
  /**
   * True only when referenceImageUrl is the user's real saved photo AND it
   * is actually attached to this call. Never true for a generic figure.
   */
  hasIdentityReference: boolean;
  /**
   * The subject brief (measurements, hair, proportions) built by
   * buildSubjectRenderingBrief. Non-empty whenever a profile row exists —
   * an identity instruction that points at an empty brief (the D15
   * regenerate shape) is a violation.
   */
  subjectBrief: string;
};

export type VisualizationGarmentInput = {
  /** The pieces to depict, in layer order. Exactly what the outfit IS. */
  pieces: { description: string; closetItemId?: string | null }[];
  /** Vision-derived anchor description, when an anchor image was analysed. */
  anchorDescription?: string | null;
  /** Anti-drift terms from the anchor vision call. */
  anchorAntiDrift?: string[] | null;
  /** Sampled anchor colour lock. */
  anchorColor?: string | null;
};

export type VisualizationCompositionInput = {
  /** Exactly one subject, full figure. There is no multi-subject outfit illustration. */
  singleSubject: true;
  /** Vesture Editorial Realism — the shared STYLE_PREAMBLE governs presentation. */
  style: 'vesture-editorial-realism';
};

export type VisualizationRequest = {
  identity: VisualizationIdentityInput;
  garments: VisualizationGarmentInput;
  composition: VisualizationCompositionInput;
  /** Which workflow produced this request (cost/logging attribution). */
  feature: VisualizationFeature;
};

// ── Request-shape validation ─────────────────────────────────────────────────

/**
 * Pure check that a visualization request satisfies the contract's
 * structural invariants — the prompt must agree with what is actually
 * attached (D11/D12 class), and an identity reference must have a real
 * subject brief behind it (D15 class). Returns the violations found;
 * an empty array means the request is contract-valid.
 */
export function validateVisualizationRequest(request: VisualizationRequest): string[] {
  const violations: string[] = [];
  const { identity, garments } = request;

  if (identity.hasIdentityReference && !identity.referenceImageUrl) {
    violations.push(
      'hasIdentityReference is true but no reference image is attached — the identity instruction would point at nothing',
    );
  }
  if (!identity.hasIdentityReference && identity.referenceImageUrl) {
    violations.push(
      'a reference image is attached but hasIdentityReference is false — the prompt would not tell the model what the image governs',
    );
  }
  if (identity.hasIdentityReference && !identity.subjectBrief.trim()) {
    violations.push(
      'hasIdentityReference is true but the subject brief is empty — the identity instruction refers to a brief that does not exist (D15)',
    );
  }
  if (
    identity.referenceImageUrl &&
    !identity.referenceImageUrl.startsWith('data:') &&
    !identity.referenceImageUrl.startsWith('https://')
  ) {
    violations.push(
      'reference image must be a data: URI or an https: URL — the client only attaches those schemes and silently drops the rest (D11)',
    );
  }
  if (!garments.pieces.length) {
    violations.push('no garment pieces to depict');
  }
  if (garments.pieces.some((p) => !p.description.trim())) {
    violations.push('a garment piece has an empty description');
  }
  return violations;
}

// ── Torso layer ceiling (Item 1c) ────────────────────────────────────────────

/**
 * The four torso slots, in layer order. A complete outfit is bottoms + one
 * top; above the primary top, at most two additional torso layers. Each
 * slot holds at most one piece, so counting filled slots is counting torso
 * pieces — no keyword heuristics on free-text descriptions.
 */
export type TorsoLayerSlots = {
  primaryTop?: unknown;
  secondaryTop?: unknown;
  thermalLayer?: unknown;
  outerwear?: unknown;
};

/**
 * Pure check for the layer ceiling: at most three torso pieces in total
 * (primary top + two). Returns the violation message when the composition
 * is over-layered, or null when it is within the ceiling. Slot-based
 * composition builders (trip fullCloset, closet-outfit) should call this
 * on the resolved slots before the request reaches the model — the prompt
 * ceiling alone cannot stop a builder that force-fills required slots.
 */
export function validateTorsoLayerCount(slots: TorsoLayerSlots): string | null {
  const filled = (['primaryTop', 'secondaryTop', 'thermalLayer', 'outerwear'] as const).filter(
    (slot) => slots[slot] != null,
  );
  if (filled.length > 3) {
    return `too many torso layers (${filled.length}: ${filled.join(', ')}) — a complete outfit is bottoms + one top, with at most two additional torso layers above the primary top`;
  }
  return null;
}

// ── Garment-reference consistency (closet-item pair sketches) ───────────────

export type GarmentReferenceConsistencyInput = {
  /** How many garment photos were available as references (pieces with an image). */
  expectedReferenceCount: number;
  /** The reference image URLs actually attached to this image call. */
  attachedReferenceImageUrls: (string | null)[];
  /** The flag the prompt builder was given — true when at least one reference is attached. */
  hasReferenceImages: boolean;
};

/**
 * Flag↔attachment consistency for GARMENT references — the same D11-class
 * check validateVisualizationRequest runs for the identity reference,
 * generalized to a pair sketch's two garment refs (R4-W). The pair prompt's
 * reference rule is order-sensitive ("image 1 = piece 1, image 2 =
 * piece 2"), so a silently dropped ref doesn't just lose detail — it
 * mislabels the surviving image. Pure; returns the violations found.
 * The full VisualizationRequest shape is deliberately NOT forced onto pair
 * sketches (isolated product shot, no subject exists); this check is the
 * one piece of it that transfers.
 */
export function validateGarmentReferenceConsistency(input: GarmentReferenceConsistencyInput): string[] {
  const violations: string[] = [];
  const attached = input.attachedReferenceImageUrls.filter((url): url is string => Boolean(url));
  if (input.hasReferenceImages && attached.length === 0) {
    violations.push(
      'hasReferenceImages is true but no garment reference image is attached — the reference rule would point at nothing',
    );
  }
  if (!input.hasReferenceImages && attached.length > 0) {
    violations.push(
      'garment reference images are attached but hasReferenceImages is false — the prompt would not tell the model what the images govern',
    );
  }
  if (attached.length < input.expectedReferenceCount) {
    violations.push(
      `only ${attached.length} of ${input.expectedReferenceCount} available garment references are attached — a dropped reference mislabels the surviving image (the pair prompt maps images to pieces by order)`,
    );
  }
  for (const url of attached) {
    if (!url.startsWith('data:') && !url.startsWith('https://')) {
      violations.push(
        'garment reference image must be a data: URI or an https: URL — the client only attaches those schemes and silently drops the rest (D11)',
      );
    }
  }
  return violations;
}

// ── Prompt-text validation ───────────────────────────────────────────────────

/**
 * Prompt-text conformance for a built sketch prompt: the identity
 * instruction and a generic-figure fragment must never both be active,
 * and a headshot-backed prompt must never carry a skin-tone negative or
 * gendered "menswear" language (D13/D14). Returns the violations found.
 */
export function validateSketchPromptText(prompt: string, hasIdentityReference: boolean): string[] {
  const violations: string[] = [];
  if (prompt.includes('menswear')) {
    violations.push('prompt contains gendered "menswear" language (D14)');
  }
  if (hasIdentityReference) {
    if (!prompt.includes('IDENTITY REFERENCE')) {
      violations.push('identity reference present but the prompt carries no identity instruction');
    }
    if (/Do not render [^.\n]*skin/i.test(prompt)) {
      violations.push('prompt contradicts the identity photo with a skin-tone negative (D13)');
    }
    if (prompt.includes('not a specific person')) {
      violations.push('prompt carries a generic-appearance fragment alongside the identity reference');
    }
  }
  return violations;
}
