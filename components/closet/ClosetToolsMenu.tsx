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
// wardrobe appeared; this sheet groups the same six actions under the two
// adopted homes — Wardrobe intelligence (analysis + score) and Wardrobe
// tools (fit check + pairing) — plus the styling entries whose canonical
// home is Create. Help me pick is NOT here: its capability moved into
// Style a piece (see StartingPiecesSection), which this menu links to.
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
  onStyleAPiece: () => void;
  onBuildFromCloset: () => void;
  onWardrobeIntelligence: () => void;
  onWardrobeScore: () => void;
  onFitCheck: () => void;
  onTogglePairSelectMode: () => void;
};

export function ClosetToolsMenu({
  visible,
  onClose,
  eligibleItemCount,
  itemCount,
  isPairSelectMode,
  onStyleAPiece,
  onBuildFromCloset,
  onWardrobeIntelligence,
  onWardrobeScore,
  onFitCheck,
  onTogglePairSelectMode,
}: ClosetToolsMenuProps) {
  const { theme } = useTheme();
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

        {/* Wardrobe intelligence — the entry point WP3 builds; the unified destination UI is WP4 */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="eyebrow" tone="muted">Wardrobe intelligence</AppText>
          {gated ? (
            <View>
              <ToolRow
                icon="layers"
                title="Wardrobe intelligence"
                description="See how complete and versatile your wardrobe is"
                onPress={() => runAfterDismiss(onWardrobeIntelligence)}
              />
              <ToolRow
                icon="star"
                title="Wardrobe Score"
                description="See how your closet scores on essentials, versatility, and trends."
                onPress={() => runAfterDismiss(onWardrobeScore)}
                showDivider={false}
              />
            </View>
          ) : eligibleItemCount > 0 ? (
            <AppText variant="secondaryBody" tone="muted">
              Add {unlockCount} more top{unlockCount === 1 ? '' : 's'}, bottom{unlockCount === 1 ? '' : 's'}, or outerwear to unlock Build from closet and Wardrobe intelligence.
            </AppText>
          ) : null}
        </View>

        {/* Wardrobe tools — contextual inventory-management and compatibility */}
        {itemCount > 0 ? (
          <View style={{ gap: spacing.xs }}>
            <AppText variant="eyebrow" tone="muted">Wardrobe tools</AppText>
            <View>
              <ToolRow
                icon="search"
                title="Does this work in my closet?"
                description="Check a piece you're considering against your wardrobe"
                onPress={() => runAfterDismiss(onFitCheck)}
              />
              {itemCount >= 2 ? (
                <ToolRow
                  icon={isPairSelectMode ? 'close' : 'add-circle'}
                  title={isPairSelectMode ? 'Cancel pairing' : 'Pair two items'}
                  description={isPairSelectMode ? 'Tap two items below, or cancel' : 'Combine e.g. a blazer + trousers into a suit'}
                  onPress={() => runAfterDismiss(onTogglePairSelectMode)}
                  showChevron={!isPairSelectMode}
                  showDivider={false}
                />
              ) : null}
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
