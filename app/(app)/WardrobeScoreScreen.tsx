import { useCallback, useState } from 'react';
import {
  RefreshControl,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';

import { AppIcon } from '@/components/ui/app-icon';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { fontFamilies, radius, spacing } from '@/constants/theme';
import type { AppTheme } from '@/constants/themes';
import { useTheme } from '@/contexts/theme-context';
import { wardrobeScoreService } from '@/services/wardrobe-score';
import type {
  WardrobeScore,
  EssentialsCoverageScore,
  VersatilityFunctionalityScore,
  TrendRelevanceScore,
  TrendItemAnnotation,
} from '@/services/wardrobe-score';

// ── Score ring helpers ────────────────────────────────────────────────────────

// Monochrome by design (see DESIGN.md) -- band strength is conveyed by ink
// weight (darker = stronger), not hue. `danger` is reserved for destructive
// actions/errors, not score tiers, so it's never used here.
function bandColor(band: string, theme: AppTheme): string {
  switch (band) {
    case 'Exceptional':
    case 'Strong':
      return theme.colors.text;
    case 'Solid':
    case 'Developing':
      return theme.colors.mutedText;
    case 'Needs Work':
      return theme.colors.subtleText;
    default:
      return theme.colors.accent;
  }
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ScoreRing({ score, size = 120 }: { score: number; size?: number }) {
  const { theme } = useTheme();
  // Simple circular score display — clean typography, no SVG dependency.
  // The numeral is deliberately proportional to the ring (0.3× its size),
  // not a fixed role: the ring renders at 120 and 130, and a fixed 22pt
  // `numeric` would be lost inside it. The serif family is the token.
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 5,
        borderColor: theme.colors.accent,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.surface,
      }}>
      <AppText
        style={{
          fontFamily: theme.fonts.serif,
          fontSize: size * 0.3,
          color: theme.colors.text,
          lineHeight: size * 0.35,
        }}>
        {score}
      </AppText>
      <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
        /100
      </AppText>
    </View>
  );
}

function DimensionBar({ label, score, maxScore = 100 }: { label: string; score: number; maxScore?: number }) {
  const { theme } = useTheme();
  const pct = Math.round((score / maxScore) * 100);
  const fill = score >= 75 ? theme.colors.text : score >= 55 ? theme.colors.mutedText : theme.colors.subtleText;

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <AppText variant="label" tone="muted">{label}</AppText>
        {/* A score names `fontFamilies.semibold` explicitly (constants/theme.ts)
            — it is not the `numeric` role, which is a fixed 22pt. */}
        <AppText style={{ fontFamily: fontFamilies.semibold, fontSize: 13, color: theme.colors.text }}>{score}</AppText>
      </View>
      <View style={{ height: 4, backgroundColor: theme.colors.subtleSurface, borderRadius: radius.sm }}>
        <View style={{ height: 4, width: `${pct}%`, backgroundColor: fill, borderRadius: radius.sm }} />
      </View>
    </View>
  );
}

function SectionCard({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        padding: spacing.lg,
        gap: spacing.md,
      }}>
      {children}
    </View>
  );
}

function Eyebrow({ children }: { children: string }) {
  const { theme } = useTheme();
  return (
    <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
      {children}
    </AppText>
  );
}

function GapCallout({ text }: { text: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
      <AppIcon name="info" color={theme.colors.accent} size={13} />
      <AppText variant="secondaryBody" tone="muted" style={{ flex: 1 }}>{text}</AppText>
    </View>
  );
}

function StrengthHighlight({ text }: { text: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
      <AppIcon name="check-circle" color={theme.colors.text} size={13} />
      <AppText variant="secondaryBody" style={{ flex: 1 }}>{text}</AppText>
    </View>
  );
}

// ── Essentials Coverage Card ──────────────────────────────────────────────────

function EssentialsCoverageCard({ data }: { data: EssentialsCoverageScore }) {
  const { theme } = useTheme();
  const [showMissing, setShowMissing] = useState(false);

  return (
    <SectionCard>
      <Eyebrow>Essentials Coverage</Eyebrow>
      <DimensionBar label={`${data.matchedCount} of ${data.totalEssentials} essentials covered`} score={data.score} />

      <View style={{ gap: spacing.sm }}>
        <DimensionBar label="Tier 1 — Foundations"  score={data.tier1Coverage} />
        <DimensionBar label="Tier 2 — Supporting"   score={data.tier2Coverage} />
        <DimensionBar label="Tier 3 — Nice to Have" score={data.tier3Coverage} />
      </View>

      {data.strengthHighlights.length > 0 && (
        <View style={{ gap: spacing.sm }}>
          {data.strengthHighlights.map((s, i) => <StrengthHighlight key={i} text={s} />)}
        </View>
      )}

      {data.gapCallouts.length > 0 && (
        <View style={{ gap: spacing.sm }}>
          {(showMissing ? data.gapCallouts : data.gapCallouts.slice(0, 3)).map((g, i) => (
            <GapCallout key={i} text={g} />
          ))}
          {data.gapCallouts.length > 3 && (
            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel={showMissing ? 'Show less' : `Show ${data.gapCallouts.length - 3} more gaps`}
              onPress={() => setShowMissing((p) => !p)}>
              <AppText variant="label" style={{ color: theme.colors.accent }}>
                {showMissing ? 'Show less' : `+${data.gapCallouts.length - 3} more gaps`}
              </AppText>
            </PressableScale>
          )}
        </View>
      )}
    </SectionCard>
  );
}

// ── Versatility Card ──────────────────────────────────────────────────────────

function VersatilityCard({ data }: { data: VersatilityFunctionalityScore }) {
  const { theme } = useTheme();
  return (
    <SectionCard>
      <Eyebrow>Versatility &amp; Functionality</Eyebrow>
      <DimensionBar label="Occasion spread" score={data.occasionSpread.score} />
      <DimensionBar label="Color distribution" score={data.colorDistribution.score} />
      <DimensionBar label="Category coverage" score={data.categoryGaps.score} />
      <DimensionBar label="Mix-and-match potential" score={data.mixAndMatch.score} />

      {data.mixAndMatch.estimatedCombinations > 0 && (
        <AppText variant="label" style={{ color: theme.colors.accent }}>
          ~{data.mixAndMatch.estimatedCombinations} outfit combinations estimated
        </AppText>
      )}

      {data.strengthHighlights.length > 0 && (
        <View style={{ gap: spacing.sm }}>
          {data.strengthHighlights.map((s, i) => <StrengthHighlight key={i} text={s} />)}
        </View>
      )}

      {data.gapCallouts.length > 0 && (
        <View style={{ gap: spacing.sm }}>
          {data.gapCallouts.slice(0, 3).map((g, i) => <GapCallout key={i} text={g} />)}
        </View>
      )}
    </SectionCard>
  );
}

// ── Trend Relevance Card ──────────────────────────────────────────────────────

function TrendLabel({ label }: { label: TrendItemAnnotation['label'] }) {
  const { theme } = useTheme();
  const color = label === 'on-trend' ? theme.colors.text : label === 'dated' ? theme.colors.subtleText : theme.colors.mutedText;
  const text = label === 'on-trend' ? 'On-trend' : label === 'dated' ? 'Dated' : 'Neutral';
  return (
    <View
      style={{
        borderRadius: radius.pill,
        paddingHorizontal: spacing.sm,
        paddingVertical: 3,
        backgroundColor: `${color}18`,
        alignSelf: 'flex-start',
      }}>
      <AppText variant="eyebrow" style={{ color }}>
        {text}
      </AppText>
    </View>
  );
}

function TrendRelevanceCard({ data }: { data: TrendRelevanceScore }) {
  const { theme } = useTheme();
  const [showAll, setShowAll] = useState(false);

  if (data.hasFallback) {
    return (
      <SectionCard>
        <Eyebrow>Trend Relevance</Eyebrow>
        <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
          <AppIcon name="info" color={theme.colors.subtleText} size={14} />
          <AppText variant="secondaryBody" tone="muted" style={{ flex: 1 }}>
            {data.fallbackReason ?? 'Upload a style guide to enable trend relevance scoring.'}
          </AppText>
        </View>
      </SectionCard>
    );
  }

  const visibleAnnotations = showAll ? data.annotations : data.annotations.slice(0, 5);

  return (
    <SectionCard>
      <Eyebrow>Trend Relevance</Eyebrow>

      {data.score !== null && (
        <DimensionBar label="Alignment with your style guide" score={data.score} />
      )}

      {data.styleGuidesSummary && (
        <AppText variant="secondaryBody" tone="muted" style={{ fontFamily: fontFamilies.italic }}>
          &quot;{data.styleGuidesSummary}&quot;
        </AppText>
      )}

      {/* Stats row */}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {[
          { count: data.onTrendCount, label: 'On-trend', color: theme.colors.text },
          { count: data.neutralCount, label: 'Neutral', color: theme.colors.mutedText },
          { count: data.datedCount, label: 'Dated', color: theme.colors.subtleText },
        ].map(({ count, label, color }) => (
          <View key={label} style={{ flex: 1, backgroundColor: theme.colors.subtleSurface, borderRadius: radius.md, padding: spacing.sm, alignItems: 'center', gap: 3 }}>
            <AppText variant="itemTitle" style={{ color }}>{count}</AppText>
            <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>{label}</AppText>
          </View>
        ))}
      </View>

      {data.strengthHighlights.length > 0 && (
        <View style={{ gap: spacing.sm }}>
          {data.strengthHighlights.map((s, i) => <StrengthHighlight key={i} text={s} />)}
        </View>
      )}

      {data.gapCallouts.length > 0 && (
        <View style={{ gap: spacing.sm }}>
          {data.gapCallouts.map((g, i) => <GapCallout key={i} text={g} />)}
        </View>
      )}

      {/* Per-item annotations */}
      {data.annotations.length > 0 && (
        <View style={{ gap: spacing.sm }}>
          <Eyebrow>Item-Level Analysis</Eyebrow>
          {visibleAnnotations.map((a) => (
            <View key={a.itemId} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
                <AppText variant="label" style={{ flex: 1 }}>{a.itemTitle}</AppText>
                <TrendLabel label={a.label} />
              </View>
              <AppText variant="metadata" tone="muted">{a.rationale}</AppText>
            </View>
          ))}

          {data.annotations.length > 5 && (
            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel={showAll ? 'Show less' : `Show all ${data.annotations.length} items`}
              onPress={() => setShowAll((p) => !p)}>
              <AppText variant="label" style={{ color: theme.colors.accent }}>
                {showAll ? 'Show less' : `Show all ${data.annotations.length} items`}
              </AppText>
            </PressableScale>
          )}
        </View>
      )}
    </SectionCard>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────

export function WardrobeScoreScreen() {
  const { theme } = useTheme();
  const [score, setScore] = useState<WardrobeScore | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadScore = useCallback(async (force = false) => {
    try {
      const result = await wardrobeScoreService.getScore(force);
      setScore(result);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load wardrobe score.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setIsLoading(true);
      loadScore(false).finally(() => setIsLoading(false));
    }, [loadScore])
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    await loadScore(true);
    setIsRefreshing(false);
  }

  return (
    <AppScreen
      scrollable
      backButton
      topInset
      avoidsKeyboard={false}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={() => void handleRefresh()}
          tintColor={theme.colors.accent}
        />
      }>
      <View style={{ gap: spacing.xl }}>

        {/* Header */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="pageTitle">Wardrobe Score</AppText>
          <AppText tone="muted">Your personal style intelligence report.</AppText>
        </View>

        {/* Loading state */}
        {isLoading ? (
          <LoadingState label="Reviewing your wardrobe." />

        ) : error ? (
          <View style={{ alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.md }}>
            <AppText tone="muted" style={{ textAlign: 'center' }}>{error}</AppText>
            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel="Try again"
              onPress={() => void handleRefresh()}>
              <AppText variant="link" style={{ color: theme.colors.accent }}>
                Try again
              </AppText>
            </PressableScale>
          </View>

        ) : score ? (
          <>
            {/* ── Hero composite score ──────────────────────────────────────── */}
            <View
              style={{
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: radius.lg,
                borderWidth: 1,
                padding: spacing.xl,
                alignItems: 'center',
                gap: spacing.md,
              }}>
              <ScoreRing score={score.compositeScore} size={130} />

              <View style={{ alignItems: 'center', gap: spacing.xs }}>
                {/* The band name is a serif editorial word, not a sans heading
                    or a number — no role fits it, so it keeps the serif token
                    at its display size. */}
                <AppText
                  style={{
                    fontFamily: theme.fonts.serif,
                    fontSize: 22,
                    color: bandColor(score.scoreBand, theme),
                    letterSpacing: 0.3,
                  }}>
                  {score.scoreBand}
                </AppText>
                <AppText
                  variant="secondaryBody"
                  tone="muted"
                  style={{ textAlign: 'center', paddingHorizontal: spacing.md }}>
                  {score.scoreBandDescription}
                </AppText>
              </View>

              <AppText
                variant="secondaryBody"
                style={{
                  textAlign: 'center',
                  paddingHorizontal: spacing.sm,
                }}>
                {score.summary}
              </AppText>

              {/* Dimension overview */}
              <View style={{ width: '100%', gap: spacing.sm, paddingTop: spacing.sm }}>
                <DimensionBar label="Essentials Coverage"         score={score.dimensions.essentialsCoverage.score} />
                <DimensionBar label="Versatility & Functionality" score={score.dimensions.versatilityFunctionality.score} />
                <DimensionBar
                  label="Trend Relevance"
                  score={score.dimensions.trendRelevance.score ?? 0}
                />
              </View>

              {/* Metadata */}
              <AppText variant="eyebrow" style={{ color: theme.colors.subtleText }}>
                {score.metadata.closetItemCount} items · v{score.metadata.scoringVersion}
              </AppText>
            </View>

            {/* ── Strengths summary ─────────────────────────────────────────── */}
            {score.strengthHighlights.length > 0 && (
              <SectionCard>
                <Eyebrow>Strengths</Eyebrow>
                <View style={{ gap: spacing.sm }}>
                  {score.strengthHighlights.map((s, i) => <StrengthHighlight key={i} text={s} />)}
                </View>
              </SectionCard>
            )}

            {/* ── Top gap callouts ──────────────────────────────────────────── */}
            {score.gapCallouts.length > 0 && (
              <SectionCard>
                <Eyebrow>Gaps to Address</Eyebrow>
                <View style={{ gap: spacing.sm }}>
                  {score.gapCallouts.map((g, i) => <GapCallout key={i} text={g} />)}
                </View>
              </SectionCard>
            )}

            {/* ── Dimension breakdowns ──────────────────────────────────────── */}
            <EssentialsCoverageCard data={score.dimensions.essentialsCoverage} />
            <VersatilityCard data={score.dimensions.versatilityFunctionality} />
            <TrendRelevanceCard data={score.dimensions.trendRelevance} />

            {/* Refresh note */}
            <AppText
              variant="metadata"
              tone="muted"
              style={{ textAlign: 'center', paddingBottom: spacing.xl }}>
              Pull to refresh · Trend score updates every 4 hours
            </AppText>
          </>
        ) : null}
      </View>
    </AppScreen>
  );
}
