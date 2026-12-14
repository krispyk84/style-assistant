import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useUploadedImage } from '@/hooks/use-uploaded-image';
import type { LookAnchorItem } from '@/types/look-request';
import { ActionPill } from './look-form-primitives';

// The description field's text — body role, applied to the bare TextInput.
const INPUT_TEXT = textRoleStyle('body');

type AnchorItemCardProps = {
  item: LookAnchorItem;
  isPrimary: boolean;
  removable: boolean;
  onChange: (item: LookAnchorItem) => void;
  onRemove: () => void;
  onPickFromCloset?: () => void;
  showSaveToCloset?: boolean;
  saveToCloset?: boolean;
  onToggleSaveToCloset?: () => void;
};

export function AnchorItemCard({
  item,
  isPrimary,
  removable,
  onChange,
  onRemove,
  onPickFromCloset,
  showSaveToCloset = false,
  saveToCloset = false,
  onToggleSaveToCloset,
}: AnchorItemCardProps) {
  const { theme } = useTheme();
  const [description, setDescription] = useState(item.description);
  const {
    image,
    uploadedImage,
    isPickingLibrary,
    isPickingCamera,
    isUploading,
    uploadProgress,
    error,
    uploadSuccessMessage,
    pickFromLibrary,
    takePhoto,
    removeImage,
  } = useUploadedImage('anchor-item', item.image, item.uploadedImage);

  const isEmpty = !description.trim() && !image && !uploadedImage;

  // Skip the mount fire: the parent's anchorItems is already initialised from
  // buildInitialAnchorItems() with the exact same values useState() gives the child,
  // so calling onChange on mount just creates a new-reference object with identical
  // values — a wasted re-render. Post-mount fires (user types, picks image) are
  // genuine state changes that must propagate to the parent.
  const hasMountedRef = useRef(false);
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    onChange({ id: item.id, description, image, uploadedImage });
  }, [description, image, item.id, onChange, uploadedImage]);

  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        overflow: 'hidden',
      }}>

      {/* Badge row — plain eyebrow caption instead of bordered pills, echoing
          the "Starting Pieces" section header just above this card, rather
          than introducing a separate pill-chrome visual language. */}
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          padding: spacing.md,
          paddingBottom: 0,
        }}>
        {/* #53a (Package 03): an empty card says what to do, not what it
            already is — no "Starting piece · Fixed" tag against a blank
            card. Once it has content, a single tag names its role. */}
        {isEmpty ? (
          <AppText variant="label" tone="muted" testID="anchor-card-badge">
            {isPrimary ? 'Add your starting piece' : 'Add another piece'}
          </AppText>
        ) : (
          <AppText variant="eyebrow" style={{ color: theme.colors.accent }} testID="anchor-card-badge">
            {isPrimary ? 'Starting piece' : 'Additional piece'}
          </AppText>
        )}
        {!isPrimary && removable ? (
          <PressableScale
            accessibilityLabel="Remove item"
            accessibilityRole="button"
            hitSlop={12}
            onPress={async () => {
              if (image || uploadedImage) {
                await removeImage();
              }
              onRemove();
            }}>
            <AppIcon color={theme.colors.subtleText} name="close" size={20} />
          </PressableScale>
        ) : null}
      </View>

      {/* Content */}
      <View style={{ gap: spacing.md, padding: spacing.md }}>

        {/* Image -- `contain`, never `cover`: this is a single item/reference
            photo a user is building an outfit around, so cropping its edges
            would hide real detail (DESIGN.md's "Immersive Outfit Viewer" /
            item-sketch containment convention — full-item visibility over a
            filled frame). */}
        {image ? (
          <View style={{ backgroundColor: theme.colors.card, borderRadius: radius.lg, overflow: 'hidden' }}>
            <Image
              contentFit="contain"
              source={{ uri: image.uri }}
              style={{ aspectRatio: 4 / 3, width: '100%' }}
            />
          </View>
        ) : uploadedImage ? (
          <View style={{ backgroundColor: theme.colors.card, borderRadius: radius.lg, overflow: 'hidden' }}>
            <Image
              contentFit="contain"
              source={{ uri: uploadedImage.publicUrl }}
              style={{ aspectRatio: 4 / 3, width: '100%' }}
            />
          </View>
        ) : null}

        {error ? <AppText style={{ color: theme.colors.danger }}>{error}</AppText> : null}
        {isUploading ? (
          <AppText tone="muted">{`Uploading ${Math.round(uploadProgress * 100)}%`}</AppText>
        ) : null}
        {!isUploading && uploadedImage ? (
          <AppText tone="muted">{uploadSuccessMessage ?? 'Upload complete.'}</AppText>
        ) : null}

        {/* Photo buttons — equal width and centered, whether there are 2 or 3 */}
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <ActionPill
            fullWidth
            icon="image"
            label="Library"
            loading={isPickingLibrary}
            onPress={pickFromLibrary}
          />
          <ActionPill
            fullWidth
            icon="camera"
            label="Camera"
            loading={isPickingCamera}
            onPress={takePhoto}
          />
          {onPickFromCloset ? (
            <ActionPill
              fullWidth
              icon="shirt"
              label="Closet"
              onPress={onPickFromCloset}
            />
          ) : null}
        </View>

        {/* Description */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="label" tone="muted">
            Description
          </AppText>
          <TextInput
            onChangeText={setDescription}
            placeholder="Describe the item..."
            placeholderTextColor={theme.colors.subtleText}
            style={{
              ...INPUT_TEXT,
              backgroundColor: theme.colors.subtleSurface,
              borderRadius: radius.lg,
              color: theme.colors.text,
              minHeight: 48,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
            }}
            value={description}
          />
        </View>

        {showSaveToCloset ? (
          <PressableScale
            onPress={onToggleSaveToCloset}
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              gap: spacing.sm,
              paddingVertical: spacing.xs,
            }}>
            <AppIcon
              color={saveToCloset ? theme.colors.accent : theme.colors.mutedText}
              name={saveToCloset ? 'check-circle' : 'circle'}
              size={22}
            />
            <AppText variant="secondaryBody" tone="muted" style={{ flex: 1 }}>
              Save this piece to my closet
            </AppText>
          </PressableScale>
        ) : null}
      </View>
    </View>
  );
}
