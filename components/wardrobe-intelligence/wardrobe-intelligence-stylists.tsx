// ── Wardrobe intelligence: stylist interpretation (WP4) ─────────────────────
// Vittorio + Alessandra, adapted from the old ClosetAnalyzerModal and
// restyled to Swiss Analytics: flat hairline-divided rows instead of bordered
// recommendation cards, same voices, same five-additions-per-stylist
// contract, same low-priority flag. The interpretation is AI-assisted
// reading of the deterministic numbers — it never modifies the score.

import { Image } from 'expo-image';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { fontFamilies, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { STYLISTS } from '@/lib/stylists';
import type { ClosetAnalyseRecommendation, ClosetAnalyseResponse, ClosetAnalyseStylist } from '@/types/api';

// ── Stale interpretation note + not-yet-generated placeholder (WP1b) ──────────
// The score and stats are always fresh (deterministic, computed on-device);
// only the stylist text can go stale — a wardrobe, preference, or prompt
// change since it was generated. Opening the screen never auto-regenerates
// it; Refresh stylist insights is the explicit trigger.

export function StaleNote({ updatedAt }: { updatedAt: string | null }) {
  const { theme } = useTheme();
  const date = updatedAt ? new Date(updatedAt).toLocaleDateString() : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
      <AppIcon name="info" color={theme.colors.mutedText} size={13} />
      <AppText variant="secondaryBody" tone="muted" style={{ flex: 1 }}>
        Stylist insights{date ? ` from ${date}` : ''} — your wardrobe has changed since. Refresh stylist insights to
        update them.
      </AppText>
    </View>
  );
}

export function InterpretationPlaceholder() {
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="label">Stylist insights</AppText>
      <AppText tone="muted" variant="secondaryBody">
        Stylist insights haven&apos;t been generated yet. Refresh stylist insights to generate them — one AI call.
      </AppText>
    </View>
  );
}

// ── Stylist section ───────────────────────────────────────────────────────────

type StylistSectionProps = {
  stylistId: 'vittorio' | 'alessandra';
  /** Null when no interpretation exists yet (offline first open) — the section renders a placeholder instead of advice. */
  data: ClosetAnalyseStylist | null;
};

export function StylistSection({ stylistId, data }: StylistSectionProps) {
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
              <View>
                {data.recommendations.map((rec, i) => (
                  <RecommendationRow
                    key={`${rec.piece_name}-${i}`}
                    index={i + 1}
                    rec={rec}
                    isLast={i === data.recommendations.length - 1}
                  />
                ))}
              </View>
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

// ── Recommendation row (flat — hairline-divided, not a card) ──────────────────

function RecommendationRow({
  index,
  rec,
  isLast,
}: {
  index: number;
  rec: ClosetAnalyseRecommendation;
  isLast: boolean;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        borderBottomColor: theme.colors.border,
        borderBottomWidth: isLast ? 0 : 1,
        gap: spacing.sm,
        paddingVertical: spacing.md,
      }}>
      <View style={{ alignItems: 'baseline', flexDirection: 'row', gap: spacing.sm }}>
        <AppText tone="muted" variant="metadata">
          {index}.
        </AppText>
        <AppText variant="itemTitle" style={{ flex: 1, textTransform: 'capitalize' }}>{rec.piece_name}</AppText>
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

// ── Stylist insights block (the screen's interpretation section) ─────────────

export function StylistInsights({ analysis }: { analysis: ClosetAnalyseResponse }) {
  const hasInterpretation = analysis.vittorio !== null || analysis.alessandra !== null;
  return (
    <View style={{ gap: spacing.lg }}>
      {analysis.interpretationStale ? <StaleNote updatedAt={analysis.interpretationUpdatedAt ?? null} /> : null}
      {!hasInterpretation ? (
        <InterpretationPlaceholder />
      ) : (
        <>
          <StylistSection stylistId="vittorio" data={analysis.vittorio} />
          <StylistSection stylistId="alessandra" data={analysis.alessandra} />
        </>
      )}
    </View>
  );
}
