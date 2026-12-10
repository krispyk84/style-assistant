import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { PiecesGrid } from '@/components/outfit-anatomy/PiecesGrid';
import { StylistsNote } from '@/components/outfit-anatomy/StylistsNote';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { ErrorState } from '@/components/ui/error-state';
import { RemoteImagePanel } from '@/components/ui/remote-image-panel';
import { ScreenHeader } from '@/components/ui/screen-header';
import { radius, spacing } from '@/constants/theme';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { useMatchSensitivity } from '@/hooks/use-match-sensitivity';
import { buildChatOutfitLabeledPieces } from '@/lib/chat-outfit-details';
import { outfitChatFlow, type OutfitChatContext } from '@/lib/outfit-chat-flow';
import { formatTierLabel } from '@/lib/outfit-utils';
import { closetService } from '@/services/closet';
import type { ClosetItem } from '@/types/closet';
import type { LookTierSlug } from '@/types/look-request';

// ── Chat outfit details (CP01b, Phase 06 follow-up) ─────────────────────────
//
// The chat-scoped details destination for a chat-context outfit. ChatGPT
// challenged CP01's degradation — the viewer's "Outfit details" action
// dismissing back to chat, silently discarding the action — and Karim
// approved a real destination. This screen is it: the chat outfit's pieces
// and rationale through the canonical Anatomy presentation (PiecesGrid +
// StylistsNote), with the pieces resolved against the real closet so
// ownership captions are earned, never inferred. It is scoped to chat
// context only — it is NOT a second canonical Outfit Details screen
// (LookResultCardView keeps that role) and no other origin routes through
// it. It carries no Save / Add-to-week actions: a chat outfit has no
// request identity to save against.
//
// Viewer contract (DESIGN.md, "Bidirectional navigation"): this screen
// renders this look's full details inline, so its own illustration opens
// the viewer with `openedFromLookIds` — "Outfit details" from that viewer
// dismisses back onto this screen, never pushing a duplicate.

export function OutfitChatDetailsScreen() {
  const viewer = useImmersiveViewer();
  const sensitivity = useMatchSensitivity();
  // Tri-state: undefined = handoff not yet read; null = no context — this
  // route only exists inside the chat flow, so a stale deep link reads
  // nothing and renders the not-found state instead of a wrong outfit.
  const [context, setContext] = useState<OutfitChatContext | null | undefined>(undefined);
  const [closetItems, setClosetItems] = useState<ClosetItem[]>([]);

  useEffect(() => {
    setContext(outfitChatFlow.consumePendingDetailsContext());
  }, []);

  // Load the closet once the context is known, so the pieces resolve
  // against the real wardrobe (useTierDetailData's getItems() pattern).
  useEffect(() => {
    if (!context) return;
    void closetService.getItems().then((response) => {
      if (response.success && response.data) setClosetItems(response.data.items);
    });
  }, [context]);

  const labeledPieces = useMemo(
    () => (context ? buildChatOutfitLabeledPieces(context, closetItems, sensitivity) : []),
    [context, closetItems, sensitivity],
  );

  const tierLabel = context?.tier ? formatTierLabel(context.tier as LookTierSlug) : null;
  const title = context?.outfitTitle ?? 'Outfit';
  const imageUrl = context?.sketchImageUrl ?? null;

  function openViewer() {
    if (!imageUrl) return;
    viewer.open({
      looks: [
        {
          id: imageUrl,
          imageUrl,
          accessibilityLabel: title,
          detail: {
            title,
            whyItWorks: context?.whyItWorks,
            stylingDirection: context?.stylingDirection,
            fitNotes: context?.fitNotes,
          },
        },
      ],
      openedFromLookIds: [imageUrl],
    });
  }

  return (
    <AppScreen scrollable>
      <ScreenHeader showBack />
      {context === undefined ? null : context === null ? (
        <ErrorState
          title="Outfit unavailable"
          message="This outfit's details are only available from the chat it came from."
        />
      ) : (
        <View style={{ gap: spacing.lg }}>
          {/* Minimal editorial header — the outfit's own title plus one
              metadata line (the tier, when the subject carries one), never
              the tier repeated as a separate eyebrow. */}
          <View style={{ gap: 2 }}>
            <AppText variant="sectionHeading">{title}</AppText>
            {tierLabel ? (
              <AppText variant="metadata" tone="muted">{tierLabel}</AppText>
            ) : null}
          </View>

          {/* Complete outfit visibility — `contain`, never `cover`: the
              hero is the outfit itself, not a thumbnail crop. */}
          {imageUrl ? (
            <RemoteImagePanel
              uri={imageUrl}
              aspectRatio={3 / 4}
              resizeMode="contain"
              borderRadius={radius.lg}
              fallbackTitle="Outfit image unavailable"
              fallbackMessage="This outfit's sketch couldn't be loaded."
              imageAccessibilityLabel={title}
              onPressImage={openViewer}
            />
          ) : null}

          <PiecesGrid pieces={labeledPieces} />

          <StylistsNote
            whyItWorks={context.whyItWorks}
            stylingDirection={context.stylingDirection}
            fitNotes={context.fitNotes}
          />
        </View>
      )}
    </AppScreen>
  );
}
