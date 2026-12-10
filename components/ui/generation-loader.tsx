import { View } from 'react-native';

import { spacing } from '@/constants/theme';
import { AppText } from '@/components/ui/app-text';
import { SartorialWit } from '@/components/ui/sartorial-wit';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { useSartorialWit } from '@/hooks/use-sartorial-wit';

type GenerationLoaderProps = {
  /**
   * The ONE operational status line — built by `buildGenerationStatusLine`
   * (`lib/generation-status-line.ts`), e.g. "Curating your look." for a
   * single look or "Curating look 1 of 3." for several. It is the only
   * text that changes outside the 7 s wit cadence, and only when the
   * underlying state actually changes. A single look never shows a
   * count, so "1 of 1" is never rendered. There is no second heading:
   * a heading restating the status is the redundancy this loader
   * exists to avoid.
   */
  status: string;
  /**
   * Wardrobe-aware generation pass (Dec 2026): the active wardrobe's name
   * (e.g. "Business"), or null/undefined for "All my closet" — the common
   * case, where nothing renders here and the loader looks exactly as
   * before. The one other sanctioned addition to this composition besides
   * Sartorial Wit (DESIGN.md's "Motion, Loading & Progress"): a single
   * muted caption grouped tightly under the status line, never a second
   * heading or a status-dashboard row.
   */
  wardrobeName?: string | null;
};

/**
 * The ONE full-screen generation loader composition (DESIGN.md's
 * "Sartorial Wit" subsection). Shared by the five full-screen loader
 * branches — `GenerateOutfitsScreen`'s `stage === 'loading'` /
 * `'variations-loading'` branch, `MultiLookResults`' initial gate,
 * `app/results/[requestId]`'s initial gate, `TripResultsScreen`'s
 * initial load, and `TripDayVariantsScreen`'s variants wait — so there
 * is exactly ONE rotating instance in the app. Composition, top to
 * bottom: VestureOrbit (the sole motion indicator), the single
 * operational status line (plus an optional muted wardrobe-name caption
 * directly beneath it — see `wardrobeName`, omitted for "All my closet"),
 * then the rotating quotation closed by a short vermilion rule. No
 * divider, no sign-off, no unrelated second line of copy — a quiet
 * editorial interlude, not a status dashboard.
 *
 * The wit timer is owned by this component's lifetime via
 * `useSartorialWit`: when the P1 stage flips to
 * first-recommendation-ready the loader unmounts immediately — the
 * interval is cleared mid-quotation, with no minimum display duration.
 * Nothing here delays, replaces, or competes with the real status: the
 * Orbit is the only animation and the status line stays the accessible
 * content (the quotation is aria-hidden).
 *
 * Never mount a second rotator, never put wit in the generic
 * `LoadingState`, and never reuse this composition for a per-slot
 * loader — illustration placeholders take at most one STATIC quotation
 * (`GeneratedSketchPanel` large mode), no timer. A new full-screen
 * generation entry point renders this loader (see the canonical-loader
 * safeguard, `app/__tests__/generation-experience-canonical.test.ts`)
 * — never a bespoke `LoadingState` gate.
 */
export function GenerationLoader({ status, wardrobeName }: GenerationLoaderProps) {
  const { entry, opacity } = useSartorialWit();
  return (
    <View style={{ alignItems: 'center', gap: spacing.lg }}>
      <VestureOrbit size="large" />
      <View style={{ alignItems: 'center', gap: spacing.xs }}>
        <AppText variant="itemTitle" style={{ textAlign: 'center' }}>
          {status}
        </AppText>
        {wardrobeName ? (
          <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>
            {wardrobeName}
          </AppText>
        ) : null}
      </View>
      <SartorialWit entry={entry} opacity={opacity} />
    </View>
  );
}
