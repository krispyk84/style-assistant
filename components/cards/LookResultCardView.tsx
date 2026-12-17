import { Href, router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { FragranceRecommendationCard } from '@/components/cards/FragranceRecommendationCard';
import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { PrimaryButton } from '@/components/ui/primary-button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { outfitChatFlow } from '@/lib/outfit-chat-flow';
import { buildOutfitHeadline, buildSecondOpinionSubject, formatTierLabel } from '@/lib/outfit-utils';
import type { LookRecommendation } from '@/types/look-request';
import type { ClosetItem } from '@/types/closet';
import { AppText } from '@/components/ui/app-text';
import { PiecesGrid } from '@/components/outfit-anatomy/PiecesGrid';
import { StylistsNote } from '@/components/outfit-anatomy/StylistsNote';
import { useMatchSensitivity } from '@/hooks/use-match-sensitivity';
import { buildLabeledPieces } from './look-result-card-helpers';

// ── The canonical Outfit Details presentation ────────────────────────────────
//
// DESIGN.md's "Canonical Outfit Details" / "The Anatomy of a Look" sections.
// One open editorial composition — no enclosing card, no pill-shaped
// buttons — used by Results, Style a piece, Build from closet, Ask a
// stylist, and Tier Detail (reached from Week, Home, or a Looks collection)
// alike. A caller that has no Save/Add-to-week/Remove actions for its
// context (e.g. Tier Detail reached from Week, where the outfit is already
// planned) simply omits onSave/onAddToWeek/onRemoveFromFavourites and that
// row disappears rather than rendering permanently-disabled buttons.

/**
 * Project Swiss Package 06 (#18): on a drill-down screen the user reaches
 * AFTER already seeing this exact illustration full-bleed (Home's hero, the
 * Immersive Viewer, a Week/Looks thumbnail → Tier Detail), the ready
 * illustration renders as a reduced-width preview instead of a second
 * full-width copy, so "The pieces." starts materially higher. The whole
 * figure stays visible (same `contain` panel, same aspect, never cropped)
 * and still opens the Immersive Viewer on tap. Non-ready states render as
 * before.
 */
export const OUTFIT_DETAILS_PREVIEW_WIDTH = '60%';
/** The preview's own floor — the full-width default (400) would force a letterboxed tall box at 60% width. */
const OUTFIT_DETAILS_PREVIEW_MIN_HEIGHT = 240;

// ── Props ──────────────────────────────────────────────────────────────────────

export type LookResultCardViewProps = {
  recommendation: LookRecommendation;
  detailHref: Href;
  isSaved?: boolean;
  isSaving?: boolean;
  onSave?: () => void;
  /**
   * Opt-in Save labels (Package 07, D04 — a primary action states its
   * consequence). Tier Detail opened from History passes "Save to
   * favourites" / "Saved to favourites". Default 'Save' / 'Saved' —
   * every other caller is unchanged.
   */
  saveLabel?: string;
  savedLabel?: string;
  onAddToWeek?: () => void;
  /** A direct action — only a saved favourite's detail wires this (Tier Detail reached from Looks → Favourites). Behind the caller's own confirmation, same as the gallery tile's own "Remove from favourites". Reversible (un-favouriting, not deleting), so styled as an ordinary secondary action, not a destructive one (Project Swiss ER05). */
  onRemoveFromFavourites?: () => void;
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
  /**
   * Retries ONLY this recommendation's illustration (per failed
   * illustration, via the service's retryOutfitSketch — no new styling
   * request). Passed through to GeneratedSketchPanel's existing onAction,
   * which renders the "Retry sketch" button in the failed state. Only
   * pass it when the illustration is failed/cancelled; a pending or
   * ready illustration has nothing to retry.
   */
  onRetrySketch?: () => void;
  /**
   * In-canvas pending copy — the generation screens pass "Illustrating
   * your look." (P1 decoupling: the card renders the moment its
   * recommendation is Ready, illustration pending). Omit everywhere
   * else to keep the panel's own default.
   */
  pendingTitle?: string;
  pendingMessage?: string;
  /**
   * 'preview' (Package 06, #18) — a reduced-width ready illustration for
   * drill-down screens whose user has just seen it full-bleed (Tier
   * Detail). Default 'full' — every generation/results surface, where the
   * illustration IS the reveal, is unchanged.
   */
  illustrationPresentation?: 'full' | 'preview';
};

// ── View ───────────────────────────────────────────────────────────────────────

export function LookResultCardView({
  recommendation,
  detailHref,
  isSaved = false,
  isSaving = false,
  onSave,
  saveLabel = 'Save',
  savedLabel = 'Saved',
  onAddToWeek,
  onRemoveFromFavourites,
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
  onRetrySketch,
  pendingTitle,
  pendingMessage,
  illustrationPresentation = 'full',
}: LookResultCardViewProps) {
  const { theme } = useTheme();
  const sensitivity = useMatchSensitivity();
  const editorialTitle = useMemo(() => buildOutfitHeadline(recommendation), [recommendation]);
  const metadataLine = [formatTierLabel(recommendation.tier), ...(metadataTags ?? [])].join(' · ');
  const isPreview = illustrationPresentation === 'preview' && recommendation.sketchStatus === 'ready' && Boolean(recommendation.sketchImageUrl);
  const labeledPieces = useMemo(
    () => buildLabeledPieces(recommendation, closetItems, matchMap, anchorDescription, anchorClosetItemId, sensitivity),
    [recommendation, closetItems, matchMap, anchorDescription, anchorClosetItemId, sensitivity],
  );

  // Borderless — used only inside the compact action row, where hairline
  // dividers (not individual borders) separate the items sharing one row.
  // Visual styles only: `flex: 1` and the inter-cell `marginLeft` live on
  // PressableScale's `containerStyle` (layout in the parent), never on the
  // animated node (DESIGN.md's Week row contract).
  const actionBarItemStyle = {
    alignItems: 'center',
    borderRadius: radius.sm,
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
        <AppText variant="sectionHeading">{editorialTitle}</AppText>
        <AppText variant="metadata" tone="muted">{metadataLine}</AppText>
      </View>

      {/* Illustration — dominant, edge to edge, no enclosing card (or, on
          a drill-down, a reduced-width preview of the same panel — see
          OUTFIT_DETAILS_PREVIEW_WIDTH above). */}
      <View
        testID={isPreview ? 'outfit-details-illustration-preview' : 'outfit-details-illustration'}
        style={isPreview ? { width: OUTFIT_DETAILS_PREVIEW_WIDTH, alignSelf: 'center' } : undefined}>
        <GeneratedSketchPanel
          status={recommendation.sketchStatus}
          imageUrl={recommendation.sketchImageUrl}
          borderRadius={radius.md}
          failedDetail={recommendation.sketchErrorMessage}
          onAction={onRetrySketch}
          {...(pendingTitle !== undefined ? { pendingTitle } : {})}
          {...(pendingMessage !== undefined ? { pendingMessage } : {})}
          {...(isPreview ? { minHeight: OUTFIT_DETAILS_PREVIEW_MIN_HEIGHT } : {})}
          onPressImage={onViewImage}
          imageAccessibilityLabel={recommendation.title}
        />
      </View>

      {/* Save / Add to week — only when this context actually offers them (an
          already-planned outfit, e.g. Tier Detail from Week, has neither). */}
      {onSave || onAddToWeek ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {/* Equal halves via containerStyle: a flex in PrimaryButton's
              `style` would land on the inner animated node and NOT
              equalise the row (02C). */}
          {onSave ? (
            <PrimaryButton
              variant="secondary"
              size="compact"
              icon="bookmark"
              label={isSaved ? savedLabel : isSaving ? 'Saving' : saveLabel}
              disabled={isSaved || isSaving}
              loading={isSaving}
              onPress={onSave}
              containerStyle={{ flex: 1 }}
            />
          ) : null}
          {onAddToWeek ? (
            <PrimaryButton
              variant="secondary"
              size="compact"
              icon="calendar"
              label="Add to week"
              onPress={onAddToWeek}
              containerStyle={{ flex: 1 }}
            />
          ) : null}
        </View>
      ) : null}

      {onRemoveFromFavourites ? (
        // Project Swiss ER05: un-favouriting is reversible and never
        // touches the underlying garment/closet data — a heart icon with
        // the ordinary secondary styling, not a trash can styled as
        // destructive (the confirmation dialog still asks first either way).
        <PrimaryButton
          variant="secondary"
          size="compact"
          icon="heart"
          label="Remove from favourites"
          onPress={onRemoveFromFavourites}
          containerStyle={{ alignSelf: 'flex-start' }}
        />
      ) : null}

      {onCustomize ? (
        <PrimaryButton
          variant="secondary"
          size="compact"
          icon="sparkles"
          label="Customize look"
          onPress={onCustomize}
        />
      ) : null}

      {onUseForTripDay ? (
        <PrimaryButton
          variant="primary"
          size="compact"
          icon="swap"
          label={swapDayTitle ? `Use for ${swapDayTitle}` : 'Use for this day'}
          onPress={onUseForTripDay}
          containerStyle={{ alignSelf: 'flex-start' }}
        />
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
                  <PressableScale
                    scaleOnPress={false}
                    onPress={() => onOutfitFeedback(thumb)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    containerStyle={[{ flex: 1 }, index > 0 ? { marginLeft: spacing.xs } : null]}
                    style={[
                      actionBarItemStyle,
                      isSelected ? { backgroundColor: theme.colors.text } : null,
                    ]}>
                    <AppIcon
                      color={isSelected ? theme.colors.inverseText : theme.colors.text}
                      name={thumb === 'love' ? 'heart' : 'thumbs-down'}
                      size={16}
                    />
                    <AppText variant="label" style={{ color: isSelected ? theme.colors.inverseText : theme.colors.text }}>
                      {thumb === 'love' ? 'Love it' : 'Not for me'}
                    </AppText>
                  </PressableScale>
                </View>
              );
            })
          ) : null}
          {onSecondOpinion ? (
            <View style={{ flex: 1, flexDirection: 'row' }}>
              {onOutfitFeedback ? <View style={{ backgroundColor: theme.colors.border, marginVertical: spacing.xs, width: 1 }} /> : null}
              {/* Text-only, deliberately: icon + gap + 'Second opinion'
                  (13pt Medium, ~91.4pt) needs ~113pt but this cell is
                  ~105pt wide on a 375pt screen, so the label wrapped onto
                  two lines; the label alone fits. The chat glyph still
                  appears on 'Ask about this look' below. */}
              <PressableScale
                scaleOnPress={false}
                onPress={onSecondOpinion}
                accessibilityRole="button"
                containerStyle={[{ flex: 1 }, onOutfitFeedback ? { marginLeft: spacing.xs } : null]}
                style={actionBarItemStyle}>
                <AppText variant="label">Second opinion</AppText>
              </PressableScale>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Package 06 (#21): an enabled navigation action reads as one — ink
          (not muted) label and glyph, a trailing chevron, a full 44pt row —
          so it is never mistaken for a disabled control. Visual affordance
          only; Outfit Chat behaviour is untouched (Round 9). */}
      <PressableScale
        scaleOnPress={false}
        onPress={() => {
          outfitChatFlow.setPendingContext({
            ...buildSecondOpinionSubject(recommendation),
            sketchImageUrl: recommendation.sketchImageUrl,
          });
          router.push('/outfit-chat');
        }}
        accessibilityRole="button"
        accessibilityHint="Opens a chat about this outfit"
        style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs, minHeight: 44 }}>
        <AppIcon color={theme.colors.text} name="chat" size={16} />
        <AppText variant="label" style={{ color: theme.colors.text, flex: 1 }}>Ask about this look</AppText>
        <AppIcon color={theme.colors.subtleText} name="chevron-right" size={14} />
      </PressableScale>

      {/* The full outfit selfie review — independent of any per-garment
          check (that workflow has been removed — see DESIGN.md's "Removed:
          individual garment verification"). The action is self-explanatory;
          no heading or supporting sentence needed above it. */}
      <View style={{ borderTopColor: theme.colors.border, borderTopWidth: 1, paddingTop: spacing.lg }}>
        <PrimaryButton
          variant="primary"
          size="compact"
          icon="camera"
          label="Review my outfit"
          onPress={() => router.push(detailHref)}
        />
      </View>
    </View>
  );
}
