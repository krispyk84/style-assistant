// ── Wardrobe intelligence: Swiss Analytics presentation (WP4) ───────────────
// The unified destination's deterministic sections. Flat editorial layout —
// eyebrow headings + hairline rules, no rounded stat-card grids, no
// decorative charts, no dense dashboards. One score, large and serif; the
// dimensions, composition, strengths, and gaps as precise rows. Vermilion
// appears only where the feature already used it (the score-change arrow),
// never as chrome.
//
// The numbers here are all deterministic (WP1b): the analysis total_score
// is the Wardrobe Score composite from the same 40/35/25 engine, so the
// hero shows it once and the Wardrobe Score result supplies composition
// detail only — never a second competing number.

import { useState } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { fontFamilies, radius, spacing } from '@/constants/theme';
import type { AppTheme } from '@/constants/themes';
import { useTheme } from '@/contexts/theme-context';
import type { WardrobeScore } from '@/services/wardrobe-score';
import type { ClosetAnalyseResponse } from '@/types/api';
import { buildColorDistribution } from '@/lib/wardrobe-intelligence/color-distribution';
import { describeDimensionChanges, methodologyChanged } from '@/lib/wardrobe-intelligence/delta';
import type { AnalysisBreakdown } from '@/domain/closet/closet-analysis-stats';

// ── Shared primitives ─────────────────────────────────────────────────────────

function Section({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
        {eyebrow}
      </AppText>
      {children}
    </View>
  );
}

export function SectionDivider() {
  const { theme } = useTheme();
  return <View style={{ backgroundColor: theme.colors.border, height: 1 }} />;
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
            — it is not the `numeric` role, which is a fixed 22pt. Same
            documented exception as the Wardrobe Score screen's DimensionBar. */}
        <AppText style={{ fontFamily: fontFamilies.semibold, fontSize: 13, color: theme.colors.text }}>{score}</AppText>
      </View>
      <View style={{ height: 4, backgroundColor: theme.colors.subtleSurface, borderRadius: radius.sm }}>
        <View style={{ height: 4, width: `${pct}%`, backgroundColor: fill, borderRadius: radius.sm }} />
      </View>
    </View>
  );
}

function IconRow({ icon, iconColor, children }: { icon: 'check-circle' | 'info'; iconColor: string; children: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
      <AppIcon name={icon} color={iconColor} size={13} />
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

// ── Score hero ────────────────────────────────────────────────────────────────

// Monochrome by design (see DESIGN.md) — band strength is conveyed by ink
// weight (darker = stronger), not hue. `danger` is reserved for destructive
// actions/errors, not score tiers, so it's never used here.
function bandColor(band: string | undefined, theme: AppTheme): string {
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
      return theme.colors.text;
  }
}

export function ScoreHero({
  totalScore,
  band,
  bandDescription,
  summary,
}: {
  totalScore: number;
  band?: string;
  bandDescription?: string;
  summary: string;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: spacing.sm }}>
      {/* Hero display numeral — no role defines a numeral this large.
          Documented exception, same class as the Wardrobe Score ring numeral
          and the old analysis modal's hero numeral. */}
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
        <AppText style={{ fontFamily: theme.fonts.serif, fontSize: 64, lineHeight: 72, color: theme.colors.text }}>
          {totalScore}
        </AppText>
        <AppText tone="muted" variant="numeric">/ 100</AppText>
      </View>
      {band ? (
        <AppText
          style={{
            fontFamily: theme.fonts.serif,
            fontSize: 22,
            color: bandColor(band, theme),
            letterSpacing: 0.3,
          }}>
          {band}
        </AppText>
      ) : null}
      {bandDescription ? (
        <AppText variant="secondaryBody" tone="muted" style={{ textAlign: 'center' }}>
          {bandDescription}
        </AppText>
      ) : null}
      <AppText variant="secondaryBody" style={{ textAlign: 'center', paddingHorizontal: spacing.md }}>
        {summary}
      </AppText>
    </View>
  );
}

// ── Since last time (change-based analysis) ───────────────────────────────────

export function DeltaSection({ analysis }: { analysis: ClosetAnalyseResponse }) {
  const { theme } = useTheme();
  const { delta } = analysis;
  const dimensionChanges = describeDimensionChanges(analysis.previous_sub_scores, analysis.sub_scores);
  const methodChanged = methodologyChanged(analysis.previous_methodology_version, analysis.methodology_version);
  const showArrow = delta.direction === 'up' || delta.direction === 'down';
  const arrow = delta.direction === 'up' ? '▲' : delta.direction === 'down' ? '▼' : null;
  const arrowColor = delta.direction === 'up' ? theme.colors.accent : theme.colors.danger;

  return (
    <Section eyebrow="Since last time">
      <View style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
          {showArrow ? (
            <AppText variant="label" style={{ color: arrowColor }}>
              {arrow}
            </AppText>
          ) : null}
          <AppText variant="secondaryBody" style={{ flex: 1 }}>
            {delta.summary}
          </AppText>
        </View>
        {methodChanged ? (
          <AppText variant="secondaryBody" tone="muted">
            Scoring methodology changed from {analysis.previous_methodology_version} to {analysis.methodology_version} — this
            score isn&apos;t directly comparable to the previous one.
          </AppText>
        ) : dimensionChanges.length > 0 ? (
          <View style={{ gap: 4 }}>
            {dimensionChanges.map((change) => (
              <AppText key={change.key} variant="secondaryBody" tone="muted">
                {change.label}: {change.from} → {change.to}
              </AppText>
            ))}
          </View>
        ) : null}
      </View>
    </Section>
  );
}

// ── Breakdown (five 0–10 dimensions) ──────────────────────────────────────────

const BREAKDOWN_ROWS: { key: keyof AnalysisBreakdown; label: string }[] = [
  { key: 'formality_range', label: 'Formality range' },
  { key: 'color_versatility', label: 'Colour versatility' },
  { key: 'seasonal_coverage', label: 'Seasonal coverage' },
  { key: 'layering_options', label: 'Layering options' },
  { key: 'occasion_coverage', label: 'Occasion coverage' },
];

export function BreakdownSection({ analysis }: { analysis: ClosetAnalyseResponse }) {
  const { theme } = useTheme();
  return (
    <Section eyebrow="Breakdown">
      <View style={{ gap: spacing.sm }}>
        {BREAKDOWN_ROWS.map(({ key, label }) => (
          <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppText variant="label" tone="muted" style={{ width: 128 }}>{label}</AppText>
            <View style={{ flex: 1, backgroundColor: theme.colors.border, borderRadius: radius.pill, height: 6, overflow: 'hidden' }}>
              <View
                style={{
                  width: `${(analysis.sub_scores[key] / 10) * 100}%`,
                  backgroundColor: theme.colors.accent,
                  height: '100%',
                  borderRadius: radius.pill,
                }}
              />
            </View>
            <AppText variant="caption" style={{ width: 16, textAlign: 'right' }}>
              {analysis.sub_scores[key]}
            </AppText>
          </View>
        ))}
      </View>
    </Section>
  );
}

// ── Composition ───────────────────────────────────────────────────────────────

function ShareBar({ label, count, total }: { label: string; count: number; total: number }) {
  const { theme } = useTheme();
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <AppText variant="label" tone="muted" style={{ textTransform: 'capitalize' }}>{label}</AppText>
        <AppText style={{ fontFamily: fontFamilies.semibold, fontSize: 13, color: theme.colors.text }}>
          {count} · {pct}%
        </AppText>
      </View>
      <View style={{ height: 4, backgroundColor: theme.colors.subtleSurface, borderRadius: radius.sm }}>
        <View style={{ height: 4, width: `${pct}%`, backgroundColor: theme.colors.text, borderRadius: radius.sm }} />
      </View>
    </View>
  );
}

function TopList({
  entries,
  total,
  visibleCount = 5,
}: {
  entries: [string, number][];
  total: number;
  visibleCount?: number;
}) {
  const [showAll, setShowAll] = useState(false);
  const { theme } = useTheme();
  const sorted = [...entries].sort(([, a], [, b]) => b - a);
  const visible = showAll ? sorted : sorted.slice(0, visibleCount);
  return (
    <View style={{ gap: spacing.sm }}>
      {visible.map(([label, count]) => (
        <ShareBar key={label} label={label} count={count} total={total} />
      ))}
      {sorted.length > visibleCount ? (
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel={showAll ? 'Show less' : `Show all ${sorted.length} categories`}
          onPress={() => setShowAll((p) => !p)}>
          <AppText variant="label" style={{ color: theme.colors.accent }}>
            {showAll ? 'Show less' : `Show all ${sorted.length}`}
          </AppText>
        </PressableScale>
      ) : null}
    </View>
  );
}

export function CompositionSection({ analysis }: { analysis: ClosetAnalyseResponse }) {
  const { theme } = useTheme();
  const composition = analysis.composition;
  if (!composition) return null;
  const distribution = buildColorDistribution(composition.colorFamilyCounts, composition.itemCount);
  const seasons: { key: string; label: string }[] = [
    { key: 'spring', label: 'Spring' },
    { key: 'summer', label: 'Summer' },
    { key: 'autumn', label: 'Autumn' },
    { key: 'winter', label: 'Winter' },
  ];
  const formality: { key: keyof typeof composition.formalityCounts; label: string }[] = [
    { key: 'casual', label: 'Casual' },
    { key: 'smartCasual', label: 'Smart casual' },
    { key: 'business', label: 'Business' },
    { key: 'formal', label: 'Formal' },
  ];

  return (
    <Section eyebrow="Composition">
      <View style={{ gap: spacing.lg }}>
        <TopList entries={Object.entries(composition.categoryCounts)} total={composition.itemCount} />

        {/* Colour distribution — the stacked bar keeps each family's ACTUAL
            garment colour (resolved in buildColorDistribution); a family with
            no known hex renders neutral, and items without colour data are
            counted below as unknown, not as a colour. */}
        <View style={{ gap: spacing.sm }}>
          <AppText variant="label" tone="muted">Colour</AppText>
          <View style={{ flexDirection: 'row', height: 10, borderRadius: radius.sm, overflow: 'hidden' }}>
            {distribution.segments.map((segment) => (
              <View
                key={segment.family}
                style={{ flex: segment.share, backgroundColor: segment.hex ?? theme.colors.subtleSurface }}
              />
            ))}
            {distribution.segments.length === 0 ? (
              <View style={{ flex: 1, backgroundColor: theme.colors.subtleSurface }} />
            ) : null}
          </View>
          {distribution.segments.map((segment) => (
            <View key={segment.family} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: radius.pill,
                  backgroundColor: segment.hex ?? theme.colors.subtleSurface,
                  borderWidth: segment.hex ? 0 : 1,
                  borderColor: theme.colors.border,
                }}
              />
              <AppText variant="label" tone="muted" style={{ flex: 1, textTransform: 'capitalize' }}>
                {segment.family}
              </AppText>
              <AppText variant="caption">{segment.count}</AppText>
            </View>
          ))}
          {distribution.unknownCount > 0 ? (
            <AppText variant="metadata" tone="muted">
              {distribution.unknownCount} item{distribution.unknownCount === 1 ? '' : 's'} without colour data.
            </AppText>
          ) : null}
        </View>

        <View style={{ gap: spacing.sm }}>
          <AppText variant="label" tone="muted">Formality</AppText>
          {formality.map(({ key, label }) => (
            <ShareBar key={key} label={label} count={composition.formalityCounts[key]} total={composition.itemCount} />
          ))}
        </View>

        <View style={{ gap: spacing.sm }}>
          <AppText variant="label" tone="muted">Season</AppText>
          {seasons.map(({ key, label }) => (
            <ShareBar
              key={key}
              label={label}
              count={composition.seasonCounts[key as keyof typeof composition.seasonCounts]}
              total={composition.itemCount}
            />
          ))}
          {composition.seasonCounts.unclassified > 0 ? (
            <AppText variant="metadata" tone="muted">
              {composition.seasonCounts.unclassified} item{composition.seasonCounts.unclassified === 1 ? '' : 's'} without a recorded season.
            </AppText>
          ) : null}
        </View>

        <View style={{ gap: spacing.sm }}>
          <AppText variant="label" tone="muted">Layering</AppText>
          <ShareBar label="Second layers" count={composition.layering.secondaryTop} total={composition.itemCount} />
          <ShareBar label="Thermal layers" count={composition.layering.thermalLayer} total={composition.itemCount} />
          <ShareBar label="Outerwear" count={composition.layering.outerwear} total={composition.itemCount} />
        </View>
      </View>
    </Section>
  );
}

// ── Essentials + versatility (Wardrobe Score detail) ──────────────────────────

export function EssentialsSection({ score }: { score: WardrobeScore }) {
  const { theme } = useTheme();
  const [showMissing, setShowMissing] = useState(false);
  const data = score.dimensions.essentialsCoverage;
  const missing = [...data.missingTier1, ...data.missingTier2, ...data.missingTier3];
  return (
    <Section eyebrow="Essentials coverage">
      <View style={{ gap: spacing.sm }}>
        <DimensionBar label={`${data.matchedCount} of ${data.totalEssentials} essentials covered`} score={data.score} />
        <DimensionBar label="Tier 1 — Foundations" score={data.tier1Coverage} />
        <DimensionBar label="Tier 2 — Supporting" score={data.tier2Coverage} />
        <DimensionBar label="Tier 3 — Nice to have" score={data.tier3Coverage} />
        {data.strengthHighlights.length > 0 && (
          <View style={{ gap: spacing.sm }}>
            {data.strengthHighlights.map((s, i) => (
              <IconRow key={i} icon="check-circle" iconColor={theme.colors.text}>
                <AppText variant="secondaryBody">{s}</AppText>
              </IconRow>
            ))}
          </View>
        )}
        {missing.length > 0 && (
          <View style={{ gap: spacing.sm }}>
            <AppText variant="label" tone="muted">Missing essentials</AppText>
            {(showMissing ? missing : missing.slice(0, 3)).map((label) => (
              <AppText key={label} variant="secondaryBody" tone="muted">{label}</AppText>
            ))}
            {missing.length > 3 && (
              <PressableScale
                scaleOnPress={false}
                accessibilityRole="button"
                accessibilityLabel={showMissing ? 'Show less' : `Show ${missing.length - 3} more missing essentials`}
                onPress={() => setShowMissing((p) => !p)}>
                <AppText variant="label" style={{ color: theme.colors.accent }}>
                  {showMissing ? 'Show less' : `+${missing.length - 3} more`}
                </AppText>
              </PressableScale>
            )}
          </View>
        )}
      </View>
    </Section>
  );
}

export function VersatilitySection({ score }: { score: WardrobeScore }) {
  const { theme } = useTheme();
  const data = score.dimensions.versatilityFunctionality;
  return (
    <Section eyebrow="Versatility & functionality">
      <View style={{ gap: spacing.sm }}>
        <DimensionBar label="Occasion spread" score={data.occasionSpread.score} />
        <DimensionBar label="Colour distribution" score={data.colorDistribution.score} />
        <DimensionBar label="Category coverage" score={data.categoryGaps.score} />
        <DimensionBar label="Mix-and-match potential" score={data.mixAndMatch.score} />
        {data.mixAndMatch.estimatedCombinations > 0 && (
          <AppText variant="label" style={{ color: theme.colors.accent }}>
            ~{data.mixAndMatch.estimatedCombinations} outfit combinations estimated
          </AppText>
        )}
      </View>
    </Section>
  );
}

// ── Strengths, gaps, balance ──────────────────────────────────────────────────

export function StrengthsSection({ score }: { score: WardrobeScore }) {
  const { theme } = useTheme();
  if (score.strengthHighlights.length === 0) return null;
  return (
    <Section eyebrow="Strengths">
      <View style={{ gap: spacing.sm }}>
        {score.strengthHighlights.map((s, i) => (
          <IconRow key={i} icon="check-circle" iconColor={theme.colors.text}>
            <AppText variant="secondaryBody">{s}</AppText>
          </IconRow>
        ))}
      </View>
    </Section>
  );
}

export function GapsSection({ score }: { score: WardrobeScore }) {
  const { theme } = useTheme();
  if (score.gapCallouts.length === 0) return null;
  return (
    <Section eyebrow="Gaps to address">
      <View style={{ gap: spacing.sm }}>
        {score.gapCallouts.map((g, i) => (
          <IconRow key={i} icon="info" iconColor={theme.colors.accent}>
            <AppText variant="secondaryBody" tone="muted">{g}</AppText>
          </IconRow>
        ))}
      </View>
    </Section>
  );
}

export function BalanceSection({ analysis }: { analysis: ClosetAnalyseResponse }) {
  const { theme } = useTheme();
  if (!analysis.deficient_category && !analysis.excess_category) return null;
  return (
    <Section eyebrow="Balance">
      <View style={{ gap: spacing.sm }}>
        {analysis.deficient_category ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ backgroundColor: theme.colors.danger, borderRadius: radius.pill, height: 6, width: 6 }} />
            <AppText variant="eyebrow" tone="muted">Underweight in</AppText>
            <AppText variant="secondaryBody" style={{ textTransform: 'capitalize', flex: 1 }}>
              {analysis.deficient_category}
            </AppText>
          </View>
        ) : null}
        {analysis.excess_category ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ backgroundColor: theme.colors.accent, borderRadius: radius.pill, height: 6, width: 6 }} />
            <AppText variant="eyebrow" tone="muted">Heavy on</AppText>
            <AppText variant="secondaryBody" style={{ textTransform: 'capitalize', flex: 1 }}>
              {analysis.excess_category}
            </AppText>
          </View>
        ) : null}
      </View>
    </Section>
  );
}

// ── Wear — most used / underutilized ──────────────────────────────────────────

export function WearSection({ analysis }: { analysis: ClosetAnalyseResponse }) {
  const composition = analysis.composition;
  if (!composition) return null;
  const hasMost = composition.mostAnchored.length > 0;
  const hasLeast = composition.leastUsed.length > 0;
  if (!hasMost && !hasLeast) return null;
  return (
    <Section eyebrow="Wear">
      <View style={{ gap: spacing.md }}>
        {hasMost && (
          <View style={{ gap: spacing.sm }}>
            <AppText variant="label" tone="muted">Most used</AppText>
            {composition.mostAnchored.map((item) => (
              <View key={item.title} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <AppText variant="secondaryBody" style={{ flex: 1 }}>{item.title}</AppText>
                <AppText variant="caption" tone="muted">
                  {item.timesAnchored} anchor{item.timesAnchored === 1 ? '' : 's'}
                </AppText>
              </View>
            ))}
          </View>
        )}
        {hasLeast && (
          <View style={{ gap: spacing.sm }}>
            <AppText variant="label" tone="muted">Underutilized</AppText>
            {composition.leastUsed.map((item) => (
              <View key={item.title} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <AppText variant="secondaryBody" style={{ flex: 1 }}>{item.title}</AppText>
                <AppText variant="caption" tone="muted" style={{ textTransform: 'capitalize' }}>{item.category}</AppText>
              </View>
            ))}
            {/* Honest proxy: Vesture tracks outfit anchors, not wears — say
                so rather than presenting these as "never worn". */}
            <AppText variant="metadata" tone="muted">
              Based on outfit anchors — Vesture doesn&apos;t track how often you wear a piece.
            </AppText>
          </View>
        )}
      </View>
    </Section>
  );
}

// ── Trend note (the on-device fallback, stated plainly) ───────────────────────

export function TrendNote({ score }: { score: WardrobeScore }) {
  const trend = score.dimensions.trendRelevance;
  if (!trend.hasFallback) return null;
  return (
    <AppText variant="secondaryBody" tone="muted" style={{ textAlign: 'center' }}>
      Trend relevance isn&apos;t scored on-device — no style guide is uploaded. The score uses a neutral 50 with a 5%
      penalty until one is.
    </AppText>
  );
}
