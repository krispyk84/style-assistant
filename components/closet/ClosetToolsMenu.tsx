import { useRef } from 'react';
import { View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── Closet tools menu — the compact replacement for the old Options ──────────
// accordion (WP3). The accordion expanded to nearly a full screen before the
// wardrobe appeared; this sheet groups the same five actions under the three
// adopted homes — Styling, Analysis (the unified Wardrobe intelligence
// destination, WP4), and Wardrobe tools (fit check + pairing) — plus the
// styling entries whose canonical home is Create. Help me pick is NOT here:
// its capability moved into Style a piece (see StartingPiecesSection),
// which this menu links to. There used to be a separate "Wardrobe Score"
// row here; WP4 folded the score into the Wardrobe intelligence destination,
// so the row is gone — one destination, one number.
//
// Actions run deferred from onDismissed (the CreateSheet pattern): a tapped
// row stores its action and closes this sheet; the action itself — a
// navigation, or opening another sheet — runs only after this one is fully
// gone, so a new screen or sheet never presents over a leaving one.

export type ClosetToolsMenuProps = {
  visible: boolean;
  onClose: () => void;
  /** Tops/bottoms/outerwear only — gates Build from closet + Wardrobe intelligence. */
  eligibleItemCount: number;
  itemCount: number;
  isPairSelectMode: boolean;
  isBulkSelectMode: boolean;
  onStyleAPiece: () => void;
  onBuildFromCloset: () => void;
  onWardrobeIntelligence: () => void;
  onFitCheck: () => void;
  onTogglePairSelectMode: () => void;
  /** Enters bulk assignment (or picks the target wardrobe first). */
  onAddToWardrobe: () => void;
  /** Exits bulk assignment — the tools row flips to this while bulk is active. */
  onExitBulkSelectMode: () => void;
  /** Project Rotation Package 5 — opens the new Care dashboard. A new, fourth heading: Care is a status-triage destination, a genuinely different kind from Fit Check/Pair/Add-to-wardrobe's one-shot actions (ROTATION_INTERACTION_SPEC.md §5's own open decision, resolved in favor of a new heading rather than folding into Wardrobe tools). */
  onCareDashboard: () => void;
  /** A short, plain-text count of garments needing attention — omitted (no subtitle) when empty, never a numeric pill or colored dot. */
  careNeedsAttentionCount?: number;
};

export function ClosetToolsMenu({
  visible,
  onClose,
  eligibleItemCount,
  itemCount,
  isPairSelectMode,
  isBulkSelectMode,
  onStyleAPiece,
  onBuildFromCloset,
  onWardrobeIntelligence,
  onFitCheck,
  onTogglePairSelectMode,
  onAddToWardrobe,
  onExitBulkSelectMode,
  onCareDashboard,
  careNeedsAttentionCount = 0,
}: ClosetToolsMenuProps) {
  const pendingActionRef = useRef<(() => void) | null>(null);

  function handleDismissed() {
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    onClose();
    action?.();
  }

  function runAfterDismiss(action: () => void) {
    if (pendingActionRef.current) return;
    pendingActionRef.current = action;
    onClose();
  }

  const gated = eligibleItemCount >= 10;
  const unlockCount = 10 - eligibleItemCount;

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onDismissed={handleDismissed}
      accessibilityLabel="Closet tools">
      <View style={{ gap: spacing.lg, paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, paddingTop: spacing.sm }}>
        <AppText variant="itemTitle">Closet tools</AppText>

        {/* Styling — canonical home is Create; these rows open the same workflows */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="eyebrow" tone="muted">Styling</AppText>
          <View>
            <ToolRow
              icon="shirt"
              title="Style a piece"
              description="Start with one garment. Explore what goes with it."
              onPress={() => runAfterDismiss(onStyleAPiece)}
            />
            {gated ? (
              <ToolRow
                icon="magic-wand"
                title="Build from closet"
                description="Built entirely from what you already own"
                onPress={() => runAfterDismiss(onBuildFromCloset)}
                showDivider={false}
              />
            ) : null}
          </View>
        </View>

        {/* Analysis — the unified Wardrobe intelligence destination (WP4).
            The heading used to read "Wardrobe intelligence", duplicating the
            row's own label; renamed so the heading names the group and the
            row names the destination. */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="eyebrow" tone="muted">Analysis</AppText>
          {gated ? (
            <View>
              <ToolRow
                icon="layers"
                title="Wardrobe intelligence"
                description="See how complete and versatile your wardrobe is"
                onPress={() => runAfterDismiss(onWardrobeIntelligence)}
                showDivider={false}
              />
            </View>
          ) : eligibleItemCount > 0 ? (
            <AppText variant="secondaryBody" tone="muted">
              Add {unlockCount} more top{unlockCount === 1 ? '' : 's'}, bottom{unlockCount === 1 ? '' : 's'}, or outerwear to unlock Build from closet and Wardrobe intelligence.
            </AppText>
          ) : null}
        </View>

        {/* Care — Project Rotation Package 5 */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="eyebrow" tone="muted">Care</AppText>
          <View>
            <ToolRow
              icon="layers"
              title="Care dashboard"
              description={careNeedsAttentionCount > 0 ? `${careNeedsAttentionCount} item${careNeedsAttentionCount === 1 ? '' : 's'} need attention` : 'Track laundering, pressing and dry cleaning'}
              onPress={() => runAfterDismiss(onCareDashboard)}
              showDivider={false}
            />
          </View>
        </View>

        {/* Wardrobe tools — contextual inventory-management and compatibility.
            Titles shortened (Project Swiss Package 05 — #31, confirmed under
            O-8): the title names the tool, the description carries the
            meaning. Wardrobe intelligence stays where it is (O-4 — its
            placement is evaluated in Round 10, not moved here). */}
        {itemCount > 0 ? (
          <View style={{ gap: spacing.xs }}>
            <AppText variant="eyebrow" tone="muted">Wardrobe tools</AppText>
            <View>
              <ToolRow
                icon="search"
                title="Evaluate a piece"
                description="Check a piece you're considering against your wardrobe"
                onPress={() => runAfterDismiss(onFitCheck)}
              />
              {itemCount >= 2 ? (
                <ToolRow
                  icon={isPairSelectMode ? 'close' : 'add-circle'}
                  title={isPairSelectMode ? 'Cancel pairing' : 'Create a set'}
                  description={isPairSelectMode ? 'Tap two items below, or cancel' : 'Combine e.g. a blazer + trousers into a suit'}
                  onPress={() => runAfterDismiss(onTogglePairSelectMode)}
                  showChevron={!isPairSelectMode}
                />
              ) : null}
              <ToolRow
                icon={isBulkSelectMode ? 'close' : 'archive'}
                title={isBulkSelectMode ? 'Cancel adding to wardrobe' : 'Add to wardrobe'}
                description={isBulkSelectMode ? 'Tap Done, or cancel' : 'Select pieces to add to a wardrobe'}
                onPress={() => runAfterDismiss(isBulkSelectMode ? onExitBulkSelectMode : onAddToWardrobe)}
                showChevron={!isBulkSelectMode}
                showDivider={false}
              />
            </View>
          </View>
        ) : null}
      </View>
    </BottomSheetModal>
  );
}

// ── One hairline-divided row (DESIGN.md → Lists): no card, no border box ────
// — the row is the affordance, separated from its neighbours by a hairline
// `border` rule. Opacity-only press feedback: a full-width row scaling
// would read as the whole panel moving. (Moved here from ClosetScreenView's
// ClosetOptionRow when the accordion became this menu.)

function ToolRow({
  icon,
  title,
  description,
  onPress,
  showChevron = true,
  showDivider = true,
}: {
  icon: AppIconName;
  title: string;
  description: string;
  onPress: () => void;
  showChevron?: boolean;
  /** A hairline under every row except the last visible one. */
  showDivider?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={{
        alignItems: 'center',
        borderBottomColor: theme.colors.border,
        borderBottomWidth: showDivider ? 1 : 0,
        flexDirection: 'row',
        gap: spacing.sm,
        paddingVertical: spacing.md,
      }}>
      <AppIcon color={theme.colors.accent} name={icon} size={18} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="label">{title}</AppText>
        <AppText variant="metadata" tone="muted">{description}</AppText>
      </View>
      {showChevron ? <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} /> : null}
    </PressableScale>
  );
}
