// GEN_CONSOLIDATION — architectural regression safeguard.
//
// One application. One generation experience. The five full-screen
// generation gates must render the shared `GenerationLoader`
// (`components/ui/generation-loader.tsx`) — never the generic
// `LoadingState` — so Orbit sizing, typography, positioning, Sartorial
// Wit, and cancellation placement are identical everywhere. This test
// fails if a gate regresses to a bespoke loader, or if a new bespoke
// full-screen generation gate is introduced.
//
// The guard is deliberately structural (it reads the gate sources): the
// screens are heavy to render, and the regression it guards against is
// "someone rendered a different loader in the gate", which is visible in
// source. It asserts the positive (each gate renders GenerationLoader)
// and the negative (the old bespoke gate labels are gone), and it pins
// the remaining legitimate `LoadingState` uses so a new one cannot slip
// in unnoticed.
//
// Canonical gates (full-screen generation waits):
//   app/GenerateOutfitsScreen.tsx          Build from closet (+ variants)
//   app/results/MultiLookResults.tsx       Style a piece, multi-look
//   app/results/[requestId].tsx            Style a piece, single / tier-by-tier
//   app/TripResultsScreen.tsx              Travel planning, initial load
//   app/TripDayVariantsScreen.tsx          Trip outfit variants
//
// Legitimate exceptions (documented in the Phase 1 audit report —
// GEN_CONSOLIDATION_PHASE1_REPORT.md — and in DESIGN.md):
//   - Per-slot / per-tier loading placeholders INSIDE a results list
//     ([requestId] tier rows, MultiLookResults look cards) and the
//     TripResultsScreen progressive footer ("Styling the next day…")
//     are `LoadingState` by design: they are not full-screen gates.
//   - Ask a stylist (chat), Weekly planning and Wardrobe analysis
//     (data loads, not AI generation), illustration regeneration
//     (in-canvas GeneratedSketchPanel), and Outfit customization
//     (a sheet that routes into the canonical flow) never render a
//     full-screen generation loader — see the audit report.
//   - Haircut planner and Closet fit check are flagged in the audit
//     report as follow-ups, not canonical gates yet.
//
// If you are adding a NEW full-screen generation entry point, add it to
// the CANONICAL_GATES list below and render GenerationLoader in its
// loading branch — or document it here as a legitimate exception with
// its reason. If this test fails because you moved a gate, update the
// list and the audit report together.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function readSource(relativePath: string): string {
  return readFileSync(relativePath, 'utf8');
}

function countOccurrences(source: string, needle: string): number {
  return source.split(needle).length - 1;
}

// The five full-screen generation gates, and the number of legitimate
// (non-gate) `LoadingState` uses each file still carries. A gate file
// with 0 legitimate uses must contain no `LoadingState` at all.
const CANONICAL_GATES: {
  file: string;
  /** Legitimate non-gate LoadingState uses (per-slot / per-tier / footer). */
  legitimateLoadingStates: number;
  /** A distinctive fragment of the legitimate LoadingState use, if any — proves the counted one is the documented one. */
  legitimateLoadingStateMarker?: string;
}[] = [
  { file: 'app/GenerateOutfitsScreen.tsx', legitimateLoadingStates: 0 },
  {
    file: 'app/results/MultiLookResults.tsx',
    legitimateLoadingStates: 1,
    legitimateLoadingStateMarker: 'progress={{ current: readyCount, total: totalLooks }}',
  },
  {
    file: 'app/results/[requestId].tsx',
    legitimateLoadingStates: 1,
    legitimateLoadingStateMarker: 'label={formatTierLabel(tier)}',
  },
  {
    file: 'app/TripResultsScreen.tsx',
    legitimateLoadingStates: 1,
    legitimateLoadingStateMarker: 'label="Styling the next day…"',
  },
  { file: 'app/TripDayVariantsScreen.tsx', legitimateLoadingStates: 0 },
];

// The old bespoke full-screen gate labels. None of them may appear as a
// LoadingState label in a gate file — their presence means the gate was
// rebuilt with the generic loader instead of the canonical one. (The
// strings may still appear elsewhere, e.g. MultiLookResults' per-slot
// label is built from a ternary — so the check is scoped to a
// `<LoadingState` block carrying the literal label.)
const RETIRED_GATE_LABELS = [
  'label="Creating your look."',
  'label="Building your travel wardrobe…"',
  'label="Styling alternatives."',
];

describe('generation experience — canonical loader safeguard', () => {
  it.each(CANONICAL_GATES)('$file renders the canonical GenerationLoader in its full-screen gate', ({ file }) => {
    const source = readSource(file);
    expect(countOccurrences(source, '<GenerationLoader')).toBeGreaterThanOrEqual(1);
  });

  it.each(CANONICAL_GATES)(
    '$file carries only its documented non-gate LoadingState uses (no bespoke full-screen gate)',
    ({ file, legitimateLoadingStates, legitimateLoadingStateMarker }) => {
      const source = readSource(file);
      expect(countOccurrences(source, '<LoadingState')).toBe(legitimateLoadingStates);
      if (legitimateLoadingStateMarker) {
        expect(source).toContain(legitimateLoadingStateMarker);
      }
    },
  );

  it.each(CANONICAL_GATES)('$file has no retired bespoke gate label on a LoadingState', ({ file }) => {
    const source = readSource(file);
    for (const label of RETIRED_GATE_LABELS) {
      // A LoadingState carrying the retired label would read
      // `<LoadingState ... label="..." ...>` — find the label and check
      // it is not attached to a LoadingState. The label string alone is
      // not enough (a per-slot ternary may mention it), so require the
      // LoadingState tag to precede it within the same JSX element.
      const loadingStateBlocks = source.match(/<LoadingState[\s\S]*?\/>/g) ?? [];
      for (const block of loadingStateBlocks) {
        expect(block).not.toContain(label);
      }
    }
  });

  it('the canonical loader is the single status-line composition (no heading prop, no divider, no sign-off)', () => {
    const loader = readSource('components/ui/generation-loader.tsx');
    expect(loader).toContain('status: string');
    // Exactly `status` + the one sanctioned wardrobe-name caption (Dec
    // 2026, see the prop's own doc comment) — no heading prop. (The word
    // "heading" still appears in the doc comment explaining there is no
    // heading.)
    expect(loader).toContain('export function GenerationLoader({ status, wardrobeName }: GenerationLoaderProps)');
    expect(loader).not.toContain('Vesture — On style.');
  });

  it('the canonical status lines are built by the shared helper, not ad-hoc strings, in the look gates', () => {
    // The look gates (Build from closet, Style a piece) build their one
    // status line through buildGenerationStatusLine so "1 of 1" can never
    // be rendered and the wording stays identical. Trip days are not
    // looks, so TripResultsScreen builds its own single day line.
    for (const file of ['app/GenerateOutfitsScreen.tsx', 'app/results/MultiLookResults.tsx', 'app/results/[requestId].tsx']) {
      const source = readSource(file);
      expect(source).toContain('buildGenerationStatusLine');
    }
  });
});
