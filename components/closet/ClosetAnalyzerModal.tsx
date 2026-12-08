import { Image } from 'expo-image';

import { AppIcon } from '@/components/ui/app-icon';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { fontFamilies, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { STYLISTS } from '@/lib/stylists';
import type { ClosetAnalyseRecommendation, ClosetAnalyseStylist } from '@/types/api';
import type { useClosetAnalyzer } from './useClosetAnalyzer';

// ── Constants ─────────────────────────────────────────────────────────────────

const LOADING_MESSAGES = [
  'Vittorio is reviewing your wardrobe...',
  'Alessandra is weighing in...',
  'Calculating your closet score...',
  'Curating recommendations...',
];

const SUB_SCORE_LABELS: { key: keyof NonNullable<ReturnType<typeof useClosetAnalyzer>['result']>['sub_scores']; label: string }[] = [
  { key: 'formality_range', label: 'FORMALITY RANGE' },
  { key: 'color_versatility', label: 'COLOR VERSATILITY' },
  { key: 'seasonal_coverage', label: 'SEASONAL COVERAGE' },
  { key: 'layering_options', label: 'LAYERING OPTIONS' },
  { key: 'occasion_coverage', label: 'OCCASION COVERAGE' },
];

// ── Types ─────────────────────────────────────────────────────────────────────

type ClosetAnalyzerModalProps = {
  hook: ReturnType<typeof useClosetAnalyzer>;
};

// ── Component ─────────────────────────────────────────────────────────────────

export function ClosetAnalyzerModal({ hook }: ClosetAnalyzerModalProps) {
  const { theme } = useTheme();

  // Custom animated sheet -> canonical BottomSheetModal (the StylistChooserModal
  // conversion, 05B): the sheet owns motion (cubic-out, Reduce Motion
  // crossfade), drag-to-dismiss, safe-area insets and backdrop. The parent
  // mounts this unconditionally, so visible=false plays the exit animation
  // before teardown; hook.close() only flips isOpen.
  return (
    <BottomSheetModal
      visible={hook.isOpen}
      onClose={hook.close}
      maxHeight="90%"
      accessibilityLabel="Wardrobe intelligence">
      <ScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg, paddingTop: spacing.md }}>

        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ gap: 2 }}>
            <AppText variant="sectionHeading">Wardrobe intelligence</AppText>
            <AppText tone="muted" variant="secondaryBody">Wardrobe completeness report</AppText>
          </View>
          <PressableScale accessibilityLabel="Close" accessibilityRole="button" hitSlop={11} onPress={hook.close}>
            <AppIcon color={theme.colors.mutedText} name="close" size={22} />
          </PressableScale>
        </View>

        {/* Content */}
        {hook.modalState === 'loading' ? (
          <LoadingView />
        ) : hook.modalState === 'result' && hook.result ? (
          <ResultsView result={hook.result} onRefresh={hook.refresh} onClose={hook.close} />
        ) : (
          <ErrorView error={hook.error} onRetry={hook.refresh} onClose={hook.close} />
        )}
      </ScrollView>
    </BottomSheetModal>
  );
}

// ── Loading view ──────────────────────────────────────────────────────────────

function LoadingView() {
  const [messageIndex, setMessageIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % LOADING_MESSAGES.length);
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  return (
    <View style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl }}>
      <VestureOrbit size="large" accessibilityLabel="Analysing your wardrobe" />
      <AppText tone="muted" style={{ textAlign: 'center' }}>
        {LOADING_MESSAGES[messageIndex]}
      </AppText>
    </View>
  );
}

// ── Error view ────────────────────────────────────────────────────────────────

type ErrorViewProps = {
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
};

function ErrorView({ error, onRetry, onClose }: ErrorViewProps) {
  const { theme } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl }}>
      <AppIcon color={theme.colors.danger} name="warning" size={36} />
      <AppText style={{ textAlign: 'center', color: theme.colors.danger }}>
        {error ?? 'Something went wrong. Please try again.'}
      </AppText>
      <PrimaryButton label="Try again" onPress={onRetry} variant="secondary" />
      <PressableScale accessibilityLabel="Close" accessibilityRole="button" hitSlop={11} onPress={onClose}>
        <AppText tone="muted" variant="secondaryBody">Close</AppText>
      </PressableScale>
    </View>
  );
}

// ── Results view ──────────────────────────────────────────────────────────────

type ResultsViewProps = {
  result: NonNullable<ReturnType<typeof useClosetAnalyzer>['result']>;
  onRefresh: () => void;
  onClose: () => void;
};

function ResultsView({ result, onRefresh, onClose }: ResultsViewProps) {
  const hasInterpretation = result.vittorio !== null || result.alessandra !== null;
  return (
    <View style={{ gap: spacing.xl }}>
      <ScoreSection result={result} />
      <DeltaSection delta={result.delta} />
      <CategoryCallouts
        deficient={result.deficient_category}
        excess={result.excess_category}
      />
      <Divider />
      {result.interpretationStale ? <StaleNote updatedAt={result.interpretationUpdatedAt ?? null} /> : null}
      {!hasInterpretation ? (
        <InterpretationPlaceholder />
      ) : (
        <>
          <StylistSection stylistId="vittorio" data={result.vittorio} />
          <Divider />
          <StylistSection stylistId="alessandra" data={result.alessandra} />
        </>
      )}
      <Footer onRefresh={onRefresh} onClose={onClose} />
    </View>
  );
}

// ── Stale interpretation note + not-yet-generated placeholder (WP1b) ──────────
// The score and stats above are always fresh (deterministic, computed
// on-device); only the stylist text can go stale — a wardrobe, preference,
// or prompt change since it was generated. Opening the screen never
// auto-regenerates it; Refresh analysis is the explicit trigger.

function StaleNote({ updatedAt }: { updatedAt: string | null }) {
  const { theme } = useTheme();
  const date = updatedAt ? new Date(updatedAt).toLocaleDateString() : null;
  return (
    <View
      style={{
        backgroundColor: theme.colors.subtleSurface,
        borderRadius: radius.lg,
        padding: spacing.md,
      }}>
      <AppText variant="secondaryBody">
        Stylist insights{date ? ` from ${date}` : ''} — your wardrobe has changed since. Refresh analysis to update them.
      </AppText>
    </View>
  );
}

function InterpretationPlaceholder() {
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="label">Stylist insights</AppText>
      <AppText tone="muted" variant="secondaryBody">
        Stylist insights haven&apos;t been generated yet. Refresh analysis to generate them — one AI call.
      </AppText>
    </View>
  );
}

// ── Delta + category callouts ─────────────────────────────────────────────────

function DeltaSection({ delta }: { delta: ResultsViewProps['result']['delta'] }) {
  const { theme } = useTheme();
  if (!delta) return null;
  const showArrow = delta.direction === 'up' || delta.direction === 'down';
  const arrow = delta.direction === 'up' ? '▲' : delta.direction === 'down' ? '▼' : null;
  const arrowColor = delta.direction === 'up' ? theme.colors.accent : theme.colors.danger;
  return (
    <View
      style={{
        alignItems: 'flex-start',
        backgroundColor: theme.colors.subtleSurface,
        borderRadius: radius.lg,
        flexDirection: 'row',
        gap: spacing.sm,
        padding: spacing.md,
      }}>
      {showArrow ? (
        <AppText variant="label" style={{ color: arrowColor }}>
          {arrow}
        </AppText>
      ) : null}
      <AppText variant="secondaryBody" style={{ flex: 1 }}>
        {delta.summary}
      </AppText>
    </View>
  );
}

function CategoryCallouts({
  deficient,
  excess,
}: {
  deficient: string;
  excess: string;
}) {
  const { theme } = useTheme();
  if (!deficient && !excess) return null;
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
      {deficient ? (
        <CalloutChip
          eyebrow="UNDERWEIGHT IN"
          body={deficient}
          accent={theme.colors.danger}
        />
      ) : null}
      {excess ? (
        <CalloutChip
          eyebrow="HEAVY ON"
          body={excess}
          accent={theme.colors.accent}
        />
      ) : null}
    </View>
  );
}

function CalloutChip({ eyebrow, body, accent }: { eyebrow: string; body: string; accent: string }) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.colors.card,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        flex: 1,
        gap: 4,
        padding: spacing.md,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ backgroundColor: accent, borderRadius: radius.pill, height: 6, width: 6 }} />
        <AppText variant="eyebrow" tone="muted">
          {eyebrow}
        </AppText>
      </View>
      <AppText variant="secondaryBody" style={{ textTransform: 'capitalize' }}>
        {body}
      </AppText>
    </View>
  );
}

// ── Score section ─────────────────────────────────────────────────────────────

type ScoreSectionProps = {
  result: NonNullable<ReturnType<typeof useClosetAnalyzer>['result']>;
};

function ScoreSection({ result }: ScoreSectionProps) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: spacing.lg }}>
      {/* Score display */}
      <View style={{ alignItems: 'center', gap: spacing.xs }}>
        <AppText variant="eyebrow" tone="muted">
          Closet versatility score
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
          {/* Hero display numeral — no role defines a numeral this large.
              Documented exception, same class as the Wardrobe Score ring
              numeral (proportional to its presentation). */}
          <AppText style={{ fontSize: 56, fontFamily: fontFamilies.semibold, lineHeight: 64 }}>
            {result.total_score}
          </AppText>
          <AppText tone="muted" variant="numeric"> / 100</AppText>
        </View>
      </View>

      {/* Summary */}
      <AppText tone="muted" variant="secondaryBody" style={{ textAlign: 'center' }}>
        {result.summary}
      </AppText>

      {/* Sub-score bars */}
      <View style={{ gap: spacing.sm }}>
        {SUB_SCORE_LABELS.map(({ key, label }) => (
          <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppText variant="eyebrow" tone="muted" style={{ width: 128 }}>
              {label}
            </AppText>
            <View
              style={{
                flex: 1,
                backgroundColor: theme.colors.border,
                borderRadius: radius.pill,
                height: 6,
                overflow: 'hidden',
              }}>
              <View
                style={{
                  width: `${(result.sub_scores[key] / 10) * 100}%`,
                  backgroundColor: theme.colors.accent,
                  height: '100%',
                  borderRadius: radius.pill,
                }}
              />
            </View>
            <AppText variant="caption" style={{ width: 16, textAlign: 'right' }}>
              {result.sub_scores[key]}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

// ── Stylist section ───────────────────────────────────────────────────────────

type StylistSectionProps = {
  stylistId: 'vittorio' | 'alessandra';
  /** Null when no interpretation exists yet (offline first open) — the section renders a placeholder instead of advice. */
  data: ClosetAnalyseStylist | null;
};

function StylistSection({ stylistId, data }: StylistSectionProps) {
  const { theme } = useTheme();
  const stylist = STYLISTS.find((s) => s.id === stylistId)!;

  return (
    <View style={{ gap: spacing.md }}>
      {/* Stylist header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View
          style={{
            borderColor: theme.colors.border,
            borderRadius: radius.pill,
            borderWidth: 1,
            height: 40,
            overflow: 'hidden',
            width: 40,
          }}>
          <Image
            contentFit="cover"
            contentPosition="top"
            source={stylist.image}
            style={{ height: '100%', width: '100%' }}
          />
        </View>
        <View style={{ gap: 1 }}>
          <AppText variant="label">{stylist.name}</AppText>
          <AppText tone="muted" variant="caption">weighs in</AppText>
        </View>
      </View>

      {data === null ? (
        <AppText tone="muted" variant="secondaryBody">
          {stylist.name}&apos;s insights haven&apos;t been generated yet.
        </AppText>
      ) : (
        <>
          {/* Weak / excess notes — always shown when present, irrespective of whether there are recommendations */}
          {data.weak_note ? (
            <StylistNote eyebrow="Where it's weak" body={data.weak_note} />
          ) : null}
          {data.excess_note ? (
            <StylistNote eyebrow="Where it's heavy" body={data.excess_note} />
          ) : null}

          {/* Recommendations */}
          {!data.has_recommendations ? (
            <AppText variant="secondaryBody" tone="muted" style={{ fontFamily: fontFamilies.italic }}>
              &ldquo;{data.no_gap_message}&rdquo;
            </AppText>
          ) : (
            <>
              <AppText variant="eyebrow" tone="muted">
                {stylist.name} would add
              </AppText>
              {data.recommendations.map((rec, i) => (
                <RecommendationCard key={i} index={i + 1} rec={rec} />
              ))}
            </>
          )}
        </>
      )}
    </View>
  );
}

function StylistNote({ eyebrow, body }: { eyebrow: string; body: string }) {
  return (
    <View style={{ gap: 4 }}>
      <AppText variant="eyebrow" tone="muted">
        {eyebrow}
      </AppText>
      <AppText variant="secondaryBody" style={{ fontFamily: fontFamilies.italic }}>
        &ldquo;{body}&rdquo;
      </AppText>
    </View>
  );
}

// ── Recommendation card ───────────────────────────────────────────────────────

function RecommendationCard({ index, rec }: { index: number; rec: ClosetAnalyseRecommendation }) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.colors.card,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        gap: spacing.sm,
        padding: spacing.md,
      }}>
      <View style={{ alignItems: 'baseline', flexDirection: 'row', gap: spacing.sm }}>
        <AppText tone="muted" variant="metadata">
          {index}.
        </AppText>
        <AppText variant="sectionHeading" style={{ flex: 1, textTransform: 'capitalize' }}>{rec.piece_name}</AppText>
        {rec.low_priority ? (
          <AppText tone="muted" variant="caption">Lower priority</AppText>
        ) : null}
      </View>
      <AppText variant="secondaryBody" tone="muted" style={{ fontFamily: fontFamilies.italic }}>
        &ldquo;{rec.reason}&rdquo;
      </AppText>
      {rec.versatility_tags.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {rec.versatility_tags.map((tag) => (
            <View
              key={tag}
              style={{
                borderColor: theme.colors.border,
                borderRadius: radius.pill,
                borderWidth: 1,
                paddingHorizontal: spacing.sm,
                paddingVertical: 2,
              }}>
              <AppText tone="muted" variant="caption">{tag}</AppText>
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, justifyContent: 'flex-end' }}>
        <AppText tone="muted" variant="caption">Impact</AppText>
        <AppText variant="caption" style={{ color: theme.colors.accent }}>
          {rec.impact_score} / 10
        </AppText>
      </View>
    </View>
  );
}

// ── Footer ────────────────────────────────────────────────────────────────────

function Footer({ onRefresh, onClose }: { onRefresh: () => void; onClose: () => void }) {
  return (
    <View style={{ gap: spacing.md, alignItems: 'center' }}>
      <PressableScale accessibilityLabel="Refresh analysis" accessibilityRole="button" hitSlop={6} onPress={onRefresh}>
        <AppText tone="muted" variant="secondaryBody" style={{ textDecorationLine: 'underline' }}>
          Refresh analysis
        </AppText>
      </PressableScale>
      <PrimaryButton label="Close" onPress={onClose} />
    </View>
  );
}

// ── Divider ───────────────────────────────────────────────────────────────────

function Divider() {
  const { theme } = useTheme();
  return <View style={{ backgroundColor: theme.colors.border, height: 1 }} />;
}
