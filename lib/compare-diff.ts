// ── Compare diff (CP06b, ChatGPT follow-up) ──────────────────────────────────
//
// A deterministic diff between two looks' pieces, computed from the same
// `LabeledPiece[]` every outfit surface already resolves — never an AI call.
// The Compare screen's default view is this diff ("What changes" /
// "What stays"), with each look's full Anatomy behind progressive
// disclosure.
//
// Grouping is by garment role (`LabeledPiece.label` — 'Starting Piece',
// 'Top', 'Outerwear', 'Shoes', …). Labels are unique within a look
// (`uniqueLabel` in look-result-card-helpers), so each role appears at
// most once per look and the pairing is 1:1. A role present in only one
// look is a change (present vs absent). Two values count as the same piece
// when they match after normalization (trim, collapse whitespace, case) —
// the display keeps look A's original text. Ownership / closet-match is
// NOT part of the diff: it is a derivation shown in the Anatomy sections,
// not a property of the recommended piece itself.

import type { LabeledPiece } from './outfit-piece-display';

export type CompareDiffRow = {
  /** Garment role, e.g. 'Top'. */
  role: string;
  /** Look A's piece text, or null when the role is absent from look A. */
  valueA: string | null;
  /** Look B's piece text, or null when the role is absent from look B. */
  valueB: string | null;
  status: 'same' | 'changed';
};

export type CompareDiff = {
  /** Roles where the two looks differ (different piece, or present in one look only). */
  changes: CompareDiffRow[];
  /** Roles where both looks carry the same piece. */
  stays: CompareDiffRow[];
};

function normalizeValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function buildCompareDiff(piecesA: LabeledPiece[], piecesB: LabeledPiece[]): CompareDiff {
  const byLabelA = new Map(piecesA.map((p) => [p.label, p.value]));
  const byLabelB = new Map(piecesB.map((p) => [p.label, p.value]));
  // Row order is first appearance: look A's piece order, then any roles
  // only look B has, in look B's order — the outfit's own top-down order,
  // not an alphabetical sort.
  const roles: string[] = [];
  for (const p of piecesA) if (!roles.includes(p.label)) roles.push(p.label);
  for (const p of piecesB) if (!roles.includes(p.label)) roles.push(p.label);

  const changes: CompareDiffRow[] = [];
  const stays: CompareDiffRow[] = [];
  for (const role of roles) {
    const valueA = byLabelA.get(role) ?? null;
    const valueB = byLabelB.get(role) ?? null;
    if (valueA !== null && valueB !== null && normalizeValue(valueA) === normalizeValue(valueB)) {
      stays.push({ role, valueA, valueB, status: 'same' });
    } else {
      changes.push({ role, valueA, valueB, status: 'changed' });
    }
  }
  return { changes, stays };
}
