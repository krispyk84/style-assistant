import { View } from 'react-native';

import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { buildLookRecommendationFromClosetOutfit } from '@/lib/closet-outfit-to-recommendation';
import { buildEditorialOutfitTitle, formatTierLabel } from '@/lib/outfit-utils';
import type { SavedClosetOutfit } from '@/lib/closet-outfit-storage';

// Compact saved-favourite row for a Build-from-closet outfit — replaces the
// old oversized ClosetOutfitCard (The Wardrobe Edit, Part IX: no oversized
// rounded cards). No separate Outfit Details route exists for this origin
// (the pieces ARE the real closet items already — see
// ClosetOutfitLookbookPage's own header comment for the same precedent),
// so tapping the row opens the Immersive Outfit Viewer directly.

type Props = {
  item: SavedClosetOutfit;
  onDelete: () => void;
};

export function ClosetOutfitFavouriteCard({ item, onDelete }: Props) {
  const { theme } = useTheme();
  const viewer = useImmersiveViewer();
  const { outfit, formality } = item;
  const editorialTitle = buildEditorialOutfitTitle(buildLookRecommendationFromClosetOutfit(outfit, formality));
  const hasSketch = Boolean(outfit.sketchImageUrl);

  function openViewer() {
    if (!hasSketch) return;
    viewer.open({
      looks: [
        {
          id: outfit.id,
          imageUrl: outfit.sketchImageUrl!,
          accessibilityLabel: editorialTitle,
          detail: { title: editorialTitle, subtitle: `${formatTierLabel(formality)} · from your closet`, whyItWorks: outfit.whyItWorks },
        },
      ],
    });
  }

  return (
    <PressableScale
      scaleOnPress={false}
      onPress={openViewer}
      style={{ alignItems: 'center', borderBottomColor: theme.colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md }}>
      <View style={{ aspectRatio: 3 / 4, backgroundColor: theme.colors.subtleSurface, borderRadius: radius.sm, overflow: 'hidden', width: 56 }}>
        <GeneratedSketchPanel mode="compact" status={outfit.sketchStatus} imageUrl={outfit.sketchImageUrl} aspectRatio={3 / 4} resizeMode="contain" imageAccessibilityLabel={editorialTitle} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="itemTitle" numberOfLines={1}>{editorialTitle}</AppText>
        <AppText variant="label" tone="muted">{formatTierLabel(formality)} · from your closet</AppText>
      </View>
      <PressableScale hitSlop={10} accessibilityLabel="Remove from favourites" onPress={onDelete} style={{ alignItems: 'center', height: 32, justifyContent: 'center', width: 32 }}>
        <AppIcon color={theme.colors.mutedText} name="trash" size={18} />
      </PressableScale>
    </PressableScale>
  );
}
