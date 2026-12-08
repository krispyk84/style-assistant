// ── Wardrobe intelligence: the unified destination (WP4, Craft Pass 09) ───────
// One screen for the whole wardrobe-intelligence experience — the WP1b
// analysis (deterministic score, five-dimension breakdown, composition,
// delta, stylist interpretation) and the Wardrobe Score detail
// (essentials, versatility, trend, strengths, gaps) — instead of the two
// competing surfaces it replaces (the ClosetAnalyzerModal and the separate
// Wardrobe Score screen, both deleted in this package).
//
// One number: the hero is the analysis total_score, which IS the Wardrobe
// Score composite from the same 40/35/25 engine — the score result supplies
// composition detail only, never a second number.
//
// Three operations, distinct in the UI and in cost:
//  - Pull to refresh (and the "Recalculate" link) re-runs the deterministic
//    layers — free, offline, never touches the AI.
//  - "Refresh stylist insights" is the explicit paid action — one AI call.
//    Opening the screen never fires it.
//  - Loading on open is the deterministic layers fresh from the snapshot
//    (zero AI calls); returning to the screen reloads silently underneath
//    the existing numbers instead of flashing a loading state.

import { useCallback } from 'react';
import { RefreshControl, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useWardrobeIntelligence } from '@/lib/wardrobe-intelligence/useWardrobeIntelligence';
import type { GenerationFailure } from '@/lib/generation-errors';
import {
  BalanceSection,
  BreakdownSection,
  CompositionSection,
  DeltaSection,
  EssentialsSection,
  GapsSection,
  ScoreHero,
  SectionDivider,
  StrengthsSection,
  TrendNote,
  VersatilitySection,
  WearSection,
} from '@/components/wardrobe-intelligence/wardrobe-intelligence-sections';
import { StylistInsights } from '@/components/wardrobe-intelligence/wardrobe-intelligence-stylists';
import type { WardrobeScore } from '@/services/wardrobe-score';

export function WardrobeIntelligenceScreen() {
  const { theme } = useTheme();
  const data = useWardrobeIntelligence();

  useFocusEffect(
    useCallback(() => {
      void data.load();
    }, [data.load]),
  );

  // First open with nothing yet: the loading state. Returning to the screen
  // reloads silently underneath the existing numbers (no flash).
  const showLoading = data.isLoading && !data.analysis && !data.score;

  return (
    <AppScreen
      scrollable
      backButton
      topInset
      avoidsKeyboard={false}
      refreshControl={
        <RefreshControl
          refreshing={data.isRecalculating}
          onRefresh={() => void data.recalculate()}
          tintColor={theme.colors.accent}
        />
      }>
      <View style={{ gap: spacing.xl }}>
        {/* Header */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="pageTitle">Wardrobe intelligence.</AppText>
          <AppText tone="muted">How complete and versatile your wardrobe is.</AppText>
        </View>

        {showLoading ? (
          <LoadingState label="Reviewing your wardrobe." />
        ) : data.hasError ? (
          // WP5: the generic message — never the raw combined error, which
          // can carry raw provider text. Both layers failed; Try again
          // re-runs the free deterministic load.
          <ErrorState
            title="Couldn't load wardrobe intelligence."
            message="Something went wrong. Please try again."
            onRetry={() => void data.load()}
          />
        ) : (
          <>
            {/* Hero — one number: the analysis total_score when present, else the deterministic composite */}
            <ScoreHero
              totalScore={data.analysis?.total_score ?? data.score?.compositeScore ?? 0}
              band={data.score?.scoreBand}
              bandDescription={data.score?.scoreBandDescription}
              summary={data.analysis?.summary ?? data.score?.summary ?? ''}
            />
            <SectionDivider />

            {data.analysis ? (
              <>
                <DeltaSection analysis={data.analysis} />
                <BreakdownSection analysis={data.analysis} />
                {data.analysis.composition ? <CompositionSection analysis={data.analysis} /> : null}
                <BalanceSection analysis={data.analysis} />
                <WearSection analysis={data.analysis} />
              </>
            ) : null}

            {data.score ? (
              <>
                <EssentialsSection score={data.score} />
                <VersatilitySection score={data.score} />
                <StrengthsSection score={data.score} />
                <GapsSection score={data.score} />
                <TrendNote score={data.score} />
              </>
            ) : null}

            {data.analysis ? (
              <>
                <StylistInsights analysis={data.analysis} />
                {data.refreshFailure ? (
                  <RefreshFailedNote failure={data.refreshFailure} onRetry={() => void data.refreshInsights()} />
                ) : null}
              </>
            ) : data.isBelowGate ? (
              <BelowGateNote message={data.analysisError} itemCount={data.score?.metadata.closetItemCount ?? 0} />
            ) : (
              // WP5: a transient analysis failure is not the gate — the
              // deterministic score and composition above are real, and
              // the failure gets its own retry instead of the gate copy.
              <AnalysisUnavailableNote failure={data.analysisFailure} onRetry={() => void data.load()} />
            )}

            <SectionDivider />
            <Footer
              methodologyVersion={data.analysis?.methodology_version}
              scoringVersion={data.score?.metadata.scoringVersion}
              itemCount={data.analysis?.composition?.itemCount ?? data.score?.metadata.closetItemCount ?? 0}
              updatedAt={data.score?.metadata.generatedAt ?? null}
              hasInsights={data.analysis !== null}
              isRefreshingInsights={data.isRefreshingInsights}
              isRecalculating={data.isRecalculating}
              onRefreshInsights={() => void data.refreshInsights()}
              onRecalculate={() => void data.recalculate()}
            />
          </>
        )}
      </View>
    </AppScreen>
  );
}

// ── A failed refresh/recalculate never clears a good result (WP5) ─────────
// When a refresh fails while a previous analysis exists, the previous
// stylist insights stay on screen and this note names the failure with a
// targeted retry — one paid call, only for the insights. The same failure
// on the initial load (no previous analysis) renders the note below
// instead, since there is nothing to preserve.

function RefreshFailedNote({ failure, onRetry }: { failure: GenerationFailure; onRetry: () => void }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="label">Stylist insights</AppText>
      <AppText variant="secondaryBody" tone="muted">
        Showing your last insights. {failure.message}
      </AppText>
      <PrimaryButton label="Try again" variant="secondary" onPress={onRetry} />
    </View>
  );
}

function AnalysisUnavailableNote({ failure, onRetry }: { failure: GenerationFailure | null; onRetry: () => void }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="label">Full report</AppText>
      <AppText variant="secondaryBody" tone="muted">
        {failure?.message ?? 'The full report could not be loaded.'}
      </AppText>
      <PrimaryButton label="Try again" variant="secondary" onPress={onRetry} />
    </View>
  );
}

// ── Below the ≥10 gate ────────────────────────────────────────────────────────
// The deterministic score and composition above are real and stay visible;
// what unlocks at 10 eligible items is the analysis itself — the
// five-dimension breakdown, the score history, and the stylist insights.
// The gate protects the AI interpretation (generic advice on a tiny
// wardrobe wastes a paid call) and the analysis snapshot chain, not the
// deterministic math (tracker §23).

function BelowGateNote({ message, itemCount }: { message: string | null; itemCount: number }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="label">Full report</AppText>
      <AppText variant="secondaryBody" tone="muted">
        {message ?? 'Add at least 10 clothing items to unlock the full report.'}
      </AppText>
      <AppText variant="secondaryBody" tone="muted">
        Your score and composition above are computed from the {itemCount} item{itemCount === 1 ? '' : 's'} you own
        today — the stylist insights, five-dimension breakdown, and score history unlock with the full report.
      </AppText>
    </View>
  );
}

// ── Footer — the three operations, distinct in cost ──────────────────────────

function Footer({
  methodologyVersion,
  scoringVersion,
  itemCount,
  updatedAt,
  hasInsights,
  isRefreshingInsights,
  isRecalculating,
  onRefreshInsights,
  onRecalculate,
}: {
  methodologyVersion?: string;
  scoringVersion?: string;
  itemCount: number;
  updatedAt: string | null;
  hasInsights: boolean;
  isRefreshingInsights: boolean;
  isRecalculating: boolean;
  onRefreshInsights: () => void;
  onRecalculate: () => void;
}) {
  const { theme } = useTheme();
  const updated = updatedAt ? new Date(updatedAt).toLocaleDateString() : null;
  return (
    <View style={{ gap: spacing.md, alignItems: 'center', paddingBottom: spacing.xl }}>
      {hasInsights ? (
        <PrimaryButton
          label="Refresh stylist insights"
          onPress={onRefreshInsights}
          loading={isRefreshingInsights}
        />
      ) : null}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Recalculate score and stats"
        onPress={onRecalculate}
        disabled={isRecalculating}>
        <AppText variant="link" style={{ color: theme.colors.accent }}>
          Recalculate score &amp; stats
        </AppText>
      </PressableScale>
      <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>
        Refreshing insights uses one AI call. Recalculating is free and works offline.
      </AppText>
      <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>
        Deterministic scoring
        {methodologyVersion ? ` · methodology ${methodologyVersion}` : ''}
        {scoringVersion ? ` · scoring v${scoringVersion}` : ''} · {itemCount} items
        {updated ? ` · Updated ${updated}` : ''}
      </AppText>
    </View>
  );
}
