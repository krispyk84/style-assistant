import { Href, router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { FragranceRecommendationCard } from '@/components/cards/FragranceRecommendationCard';
import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { outfitChatFlow } from '@/lib/outfit-chat-flow';
import { buildEditorialOutfitTitle, buildSecondOpinionSubject, formatTierLabel } from '@/lib/outfit-utils';
import type { LookRecommendation } from '@/types/look-request';
import type { ClosetItem } from '@/types/closet';
import { AppText } from '@/components/ui/app-text';
import { PiecesGrid } from '@/components/outfit-anatomy/PiecesGrid';
import { StylistsNote } from '@/components/outfit-anatomy/StylistsNote';
import { OutfitFrameworkView } from './OutfitFrameworkView';
import { buildLabeledPieces } from './look-result-card-helpers';

// ── The canonical Outfit Details presentation ────────────────────────────────
//
// DESIGN.md's "Canonical Outfit Details" / "The Anatomy of a Look" sections.
// One open editorial composition — no enclosing card, no pill-shaped
// buttons — used by Results, Style a piece, Build from closet, Ask a
// stylist, and Tier Detail (reached from Week) alike. A caller that has no
// Save/Add-to-week actions for its context (e.g. Tier Detail, where the
// outfit is already planned) simply omits onSave/onAddToWeek and that row
// disappears rather than rendering permanently-disabled buttons.

// ── Props ──────────────────────────────────────────────────────────────────────

export type LookResultCardViewProps = {
  recommendation: LookRecommendation;
  detailHref: Href;
  isSaved?: boolean;
  isSaving?: boolean;
  onSave?: () => void;
  onAddToWeek?: () => void;
  onSecondOpinion?: () => void;
  /** Closet items — used as fallback matching when matchMap is not yet populated. */
  closetItems?: ClosetItem[];
  /**
   * Pre-computed LLM matches: suggestion string → ClosetItem | null | false.
   * null = LLM found no match (local scoring runs as safety net).
   * false = rematch exhausted all candidates (no fallback).
   */
  matchMap?: Record<string, ClosetItem | null | false>;
  /** Called when thumbs-up is given for a specific matched item. */
  onMatchThumbsUp?: (suggestion: string, matchedItemId: string) => void;
  /** Called when thumbs-down is given for a specific matched item, triggering rematch. */
  onMatchThumbsDown?: (suggestion: string, matchedItemId: string) => void;
  /** Persisted per-suggestion feedback: suggestion → 'up' | 'down' | null. */
  matchFeedbackMap?: Record<string, 'up' | 'down' | null>;
  /** Suggestions currently being rematched — shows a loading indicator on that piece row. */
  regeneratingMatches?: Set<string>;
  /** User-provided anchor item description — shown first in the pieces list, never closet-matched. */
  anchorDescription?: string;
  /** Persisted outfit-level feedback for this tier. */
  outfitFeedback?: 'love' | 'hate' | null;
  /** Called when the user taps Love it or Hate it. */
  onOutfitFeedback?: (thumb: 'love' | 'hate') => void;
  /** Set only when this screen was reached via a trip day's "Swap outfit" action — the day's title, shown on the new "Use for [Day]" button. */
  swapDayTitle?: string;
  /** Called when the user picks this look to replace swapDayTitle's outfit. */
  onUseForTripDay?: () => void;
  /** Opens the Immersive Outfit Viewer for this look (components/ui/immersive-outfit-viewer.tsx) — the caller screen builds the full `looks` list (every tier/variant currently rendered) and the right initial index, since this card only knows about itself. */
  onViewImage?: () => void;
  /** The anchor piece's own uploaded photo (CreateLookInput.uploadedAnchorImage.publicUrl), when the caller has it — see lib/outfit-anatomy.ts. */
  anchorImageUrl?: string | null;
  /** The anchor's real wardrobe item id, only when it was genuinely selected from the closet — see look-result-card-helpers.ts's anchorClosetItemIdFrom(). */
  anchorClosetItemId?: string | null;
  /** Set only when the recommendation came from a named stylist persona (Ask a stylist). */
  stylistName?: string | null;
  /** Extra context tags shown alongside the tier label in the header's single metadata line (e.g. a tier's "best for" occasions) — omit when the caller has none. */
  metadataTags?: string[];
  /** Opens a caller-owned customization sheet (swap/add/remove pieces) — only Build from closet wires this today, since only it has a real wardrobe-constrained swap mechanism to offer. */
  onCustomize?: () => void;
};

// ── View ───────────────────────────────────────────────────────────────────────

export function LookResultCardView({
  recommendation,
  detailHref,
  isSaved = false,
  isSaving = false,
  onSave,
  onAddToWeek,
  onSecondOpinion,
  closetItems = [],
  matchMap,
  onMatchThumbsUp,
  onMatchThumbsDown,
  matchFeedbackMap,
  regeneratingMatches,
  anchorDescription,
  outfitFeedback,
  onOutfitFeedback,
  swapDayTitle,
  onUseForTripDay,
  onViewImage,
  anchorImageUrl,
  anchorClosetItemId,
  stylistName,
  metadataTags,
  onCustomize,
}: LookResultCardViewProps) {
  const { theme } = useTheme();
  const editorialTitle = useMemo(() => buildEditorialOutfitTitle(recommendation), [recommendation]);
  const metadataLine = [formatTierLabel(recommendation.tier), ...(metadataTags ?? [])].join(' · ');
  const labeledPieces = useMemo(
    () => buildLabeledPieces(recommendation, closetItems, matchMap, anchorDescription, anchorClosetItemId),
    [recommendation, closetItems, matchMap, anchorDescription, anchorClosetItemId],
  );

  // Base style for a standalone button (no flex — sized to its own content).
  // Row usages below add `flex: 1` explicitly so siblings share the row evenly.
  const buttonBase = {
    alignItems: 'center',
    borderRadius: radius.sm,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: spacing.sm,
  } as const;

  const outlineButtonStyle = {
    ...buttonBase,
    borderColor: theme.colors.border,
    borderWidth: 1,
    flex: 1,
  };

  // Borderless — used only inside the compact action row, where hairline
  // dividers (not individual borders) separate the items sharing one row.
  const actionBarItemStyle = {
    alignItems: 'center',
    borderRadius: radius.sm,
    flex: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    minHeight: 44,
  } as const;

  return (
    <View style={{ gap: spacing.lg }}>
      {/* Minimal editorial header — a short, deterministic title (never an
          AI rewrite; the full original title stays on `recommendation.title`,
          shown in the pieces/history views) with one metadata line beneath
          it, rather than the tier label repeated as its own eyebrow above
          the title AND again in the nav header. */}
      <View style={{ gap: 2 }}>
        <AppText variant="display">{editorialTitle}</AppText>
        <AppText tone="muted" style={{ fontSize: 13 }}>{metadataLine}</AppText>
      </View>

      {/* Illustration — dominant, edge to edge, no enclosing card */}
      <GeneratedSketchPanel
        status={recommendation.sketchStatus}
        imageUrl={recommendation.sketchImageUrl}
        borderRadius={radius.md}
        failedDetail={recommendation.sketchErrorMessage}
        onPressImage={onViewImage}
        imageAccessibilityLabel={recommendation.title}
      />

      {/* Save / Add to week — only when this context actually offers them (an
          already-planned outfit, e.g. Tier Detail from Week, has neither). */}
      {onSave || onAddToWeek ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {onSave ? (
            <Pressable
              disabled={isSaved || isSaving}
              onPress={onSave}
              style={[outlineButtonStyle, isSaved ? { backgroundColor: theme.colors.card } : null]}>
              <AppIcon color={theme.colors.text} name="bookmark" size={16} />
              <AppText style={{ fontSize: 13 }}>{isSaved ? 'Saved' : isSaving ? 'Saving...' : 'Save'}</AppText>
            </Pressable>
          ) : null}
          {onAddToWeek ? (
            <Pressable onPress={onAddToWeek} style={outlineButtonStyle}>
              <AppIcon color={theme.colors.text} name="calendar" size={16} />
              <AppText style={{ fontSize: 13 }}>Add to week</AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {onCustomize ? (
        <Pressable onPress={onCustomize} style={[buttonBase, { borderColor: theme.colors.border, borderWidth: 1, width: '100%' }]}>
          <AppIcon color={theme.colors.text} name="sparkles" size={16} />
          <AppText style={{ fontSize: 13 }}>Customize look</AppText>
        </Pressable>
      ) : null}

      {onUseForTripDay ? (
        <Pressable
          onPress={onUseForTripDay}
          style={[buttonBase, { alignSelf: 'flex-start', backgroundColor: theme.colors.accent, paddingHorizontal: spacing.lg }]}>
          <AppIcon color={theme.colors.inverseText} name="swap" size={18} />
          <AppText style={{ color: theme.colors.inverseText }}>
            {swapDayTitle ? `Use for ${swapDayTitle}` : 'Use for this day'}
          </AppText>
        </Pressable>
      ) : null}

      {/* The editorial hierarchy (DESIGN.md's "The Anatomy of a Look"):
          the pieces before the stylist's rationale — the user understands
          the outfit's composition before being asked to read about it. */}
      <PiecesGrid
        pieces={labeledPieces}
        anchorImageUrl={anchorImageUrl}
        regeneratingMatches={regeneratingMatches}
        matchFeedbackMap={matchFeedbackMap}
        onMatchThumbsUp={onMatchThumbsUp}
        onMatchThumbsDown={onMatchThumbsDown}
        isDirectWardrobeReference={!!recommendation.closetItemIds?.length}
      />

      {recommendation.framework ? <OutfitFrameworkView framework={recommendation.framework} /> : null}

      {recommendation.fragranceRecommendations?.length ? (
        <FragranceRecommendationCard recommendations={recommendation.fragranceRecommendations} />
      ) : null}

      <StylistsNote
        whyItWorks={recommendation.whyItWorks}
        stylingDirection={recommendation.stylingDirection}
        fitNotes={recommendation.fitNotes}
        stylistName={stylistName}
      />

      {/* Compact, borderless editorial action row — preference feedback +
          Second Opinion share one row, separated by hairline dividers
          rather than each sitting in its own bordered button. Black/
          neutral-grey only (never Swiss Vermilion, reserved for the
          wordmark and a short, specific list of functional accents — see
          DESIGN.md's "Signature accent color" section); a selected
          preference fills solid rather than relying on color alone. */}
      {onOutfitFeedback || onSecondOpinion ? (
        <View style={{ flexDirection: 'row' }}>
          {onOutfitFeedback ? (
            (['love', 'hate'] as const).map((thumb, index) => {
              const isSelected = outfitFeedback === thumb;
              return (
                <View key={thumb} style={{ flex: 1, flexDirection: 'row' }}>
                  {index > 0 ? <View style={{ backgroundColor: theme.colors.border, marginVertical: spacing.xs, width: 1 }} /> : null}
                  <Pressable
                    onPress={() => onOutfitFeedback(thumb)}
                    style={[
                      actionBarItemStyle,
                      index > 0 ? { marginLeft: spacing.xs } : null,
                      isSelected ? { backgroundColor: theme.colors.text } : null,
                    ]}>
                    <AppIcon
                      color={isSelected ? theme.colors.inverseText : theme.colors.text}
                      name={thumb === 'love' ? 'heart' : 'thumbs-down'}
                      size={16}
                    />
                    <AppText style={{ color: isSelected ? theme.colors.inverseText : theme.colors.text, fontSize: 13 }}>
                      {thumb === 'love' ? 'Love it' : 'Not for me'}
                    </AppText>
                  </Pressable>
                </View>
              );
            })
          ) : null}
          {onSecondOpinion ? (
            <View style={{ flex: 1, flexDirection: 'row' }}>
              {onOutfitFeedback ? <View style={{ backgroundColor: theme.colors.border, marginVertical: spacing.xs, width: 1 }} /> : null}
              <Pressable
                onPress={onSecondOpinion}
                style={[actionBarItemStyle, onOutfitFeedback ? { marginLeft: spacing.xs } : null]}>
                <AppIcon color={theme.colors.text} name="chat" size={16} />
                <AppText style={{ fontSize: 13 }}>Second opinion</AppText>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      <Pressable
        hitSlop={8}
        onPress={() => {
          outfitChatFlow.setPendingContext({
            ...buildSecondOpinionSubject(recommendation),
            sketchImageUrl: recommendation.sketchImageUrl,
          });
          router.push('/outfit-chat');
        }}
        style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
        <AppIcon color={theme.colors.mutedText} name="chat" size={14} />
        <AppText tone="muted" style={{ fontSize: 13 }}>Ask about this look</AppText>
      </Pressable>

      {/* The full outfit selfie review — independent of any per-garment
          check (that workflow has been removed — see DESIGN.md's "Removed:
          individual garment verification"). The action is self-explanatory;
          no heading or supporting sentence needed above it. */}
      <View style={{ borderTopColor: theme.colors.border, borderTopWidth: 1, paddingTop: spacing.lg }}>
        <Pressable
          onPress={() => router.push(detailHref)}
          style={[buttonBase, { backgroundColor: theme.colors.text, width: '100%' }]}>
          <AppIcon color={theme.colors.inverseText} name="camera" size={16} />
          <AppText style={{ color: theme.colors.inverseText }}>Review my outfit</AppText>
        </Pressable>
      </View>
    </View>
  );
}
