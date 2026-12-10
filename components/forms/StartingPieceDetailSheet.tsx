import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { LookAnchorItem } from '@/types/look-request';
import { ActionPill } from './look-form-primitives';

// ── Inspect / edit / replace / remove a Starting Piece ────────────────────────
// One sheet, two entry paths: tapping an existing grid tile (edit), or the
// "Describe" entry point (a blank draft that's discarded on close if it's
// never given a description or photo — see useStartingPieces.closeSheet).

// Typed text takes the `body` role's family/size (no lineHeight on a
// TextInput -- see components/ui/text-input.tsx).
const INPUT_TEXT = textRoleStyle('body');

type Props = {
  item: LookAnchorItem | null;
  isUploading: boolean;
  onChangeDescription: (text: string) => void;
  onReplaceFromCamera: () => void;
  onReplaceFromLibrary: () => void;
  onReplaceFromCloset: () => void;
  onRemove: () => void;
  onClose: () => void;
  showSaveToCloset?: boolean;
  saveToCloset?: boolean;
  onToggleSaveToCloset?: () => void;
};

export function StartingPieceDetailSheet({
  item,
  isUploading,
  onChangeDescription,
  onReplaceFromCamera,
  onReplaceFromLibrary,
  onReplaceFromCloset,
  onRemove,
  onClose,
  showSaveToCloset = false,
  saveToCloset = false,
  onToggleSaveToCloset,
}: Props) {
  const { theme } = useTheme();
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (item) setDescription(item.description);
  }, [item?.id]);

  const imageUri = item?.image?.uri ?? item?.uploadedImage?.publicUrl ?? null;

  return (
    <BottomSheetModal visible={item !== null} onClose={onClose}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', padding: spacing.lg, paddingBottom: spacing.md }}>
        <AppText variant="itemTitle">Starting piece</AppText>
        <PressableScale
          accessibilityLabel="Close"
          accessibilityRole="button"
          // 22pt glyph + 11pt slop each side = the 44pt touch-target floor.
          hitSlop={11}
          onPress={onClose}
          scaleOnPress={false}>
          <AppIcon color={theme.colors.mutedText} name="close" size={22} />
        </PressableScale>
      </View>

      <View style={{ gap: spacing.md, paddingBottom: spacing.xl, paddingHorizontal: spacing.lg }}>
        <View
          style={{
            alignItems: 'center',
            aspectRatio: 4 / 3,
            backgroundColor: theme.colors.subtleSurface,
            borderRadius: radius.md,
            justifyContent: 'center',
            overflow: 'hidden',
          }}>
          {imageUri ? (
            <Image contentFit="contain" source={{ uri: imageUri }} style={{ height: '100%', width: '100%' }} />
          ) : (
            <AppIcon color={theme.colors.subtleText} name="shirt" size={32} />
          )}
        </View>

        {isUploading ? <AppText tone="muted">Uploading photo.</AppText> : null}

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <ActionPill fullWidth icon="image" label="Library" onPress={onReplaceFromLibrary} />
          <ActionPill fullWidth icon="camera" label="Camera" onPress={onReplaceFromCamera} />
          <ActionPill fullWidth icon="shirt" label="Closet" onPress={onReplaceFromCloset} />
        </View>

        <TextInput
          accessibilityLabel="Describe the piece"
          autoCapitalize="sentences"
          onChangeText={(text) => {
            setDescription(text);
            onChangeDescription(text);
          }}
          placeholder="Describe the piece..."
          placeholderTextColor={theme.colors.subtleText}
          style={{
            backgroundColor: theme.colors.subtleSurface,
            borderRadius: radius.sm,
            color: theme.colors.text,
            fontFamily: INPUT_TEXT.fontFamily,
            fontSize: INPUT_TEXT.fontSize,
            minHeight: 48,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
          }}
          value={description}
        />

        {showSaveToCloset ? (
          <PressableScale
            accessibilityLabel="Save this piece to my closet"
            accessibilityRole="checkbox"
            accessibilityState={{ checked: saveToCloset }}
            onPress={onToggleSaveToCloset}
            scaleOnPress={false}
            style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.xs }}>
            <AppIcon
              color={saveToCloset ? theme.colors.accent : theme.colors.mutedText}
              name={saveToCloset ? 'check-circle' : 'circle'}
              size={20}
            />
            <AppText variant="secondaryBody" tone="muted" style={{ flex: 1 }}>Save this piece to my closet</AppText>
          </PressableScale>
        ) : null}

        <PressableScale
          accessibilityLabel="Remove this piece"
          accessibilityRole="button"
          onPress={onRemove}
          scaleOnPress={false}
          style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.xs }}>
          <AppIcon color={theme.colors.danger} name="trash" size={18} />
          <AppText style={{ color: theme.colors.danger }}>Remove this piece</AppText>
        </PressableScale>
      </View>
    </BottomSheetModal>
  );
}
