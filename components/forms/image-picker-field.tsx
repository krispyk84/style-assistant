import { Image } from 'expo-image';
import { View } from 'react-native';

import { radius, spacing, theme } from '@/constants/theme';
import type { LocalImageAsset } from '@/types/media';
import { AppText } from '@/components/ui/app-text';
import { FormField } from '@/components/ui/form-field';
import { ActionPill } from './look-form-primitives';

type ImagePickerFieldProps = {
  label?: string;
  hint?: string;
  image: LocalImageAsset | null;
  isPicking?: boolean;
  error?: string | null;
  statusMessage?: string | null;
  futureCameraHint?: string;
  pickLabel?: string;
  cameraLabel?: string;
  /** Bias the preview crop toward the top of the image -- use 'top' for a photo of a person's face (e.g. a headshot) so a cover crop never cuts it off. */
  contentPosition?: 'center' | 'top';
  onPick: () => void;
  onTakePhoto?: () => void;
  onRemove: () => void;
};

export function ImagePickerField({
  label,
  hint,
  image,
  isPicking = false,
  error,
  statusMessage,
  futureCameraHint,
  pickLabel = 'Choose from library',
  cameraLabel = 'Camera',
  contentPosition = 'center',
  onPick,
  onTakePhoto,
  onRemove,
}: ImagePickerFieldProps) {
  return (
    <FormField label={label} hint={hint} error={error ?? undefined}>
      <View
        style={{
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: radius.md,
          borderStyle: image ? 'solid' : 'dashed',
          borderWidth: 1,
          gap: spacing.md,
          overflow: 'hidden',
          padding: image ? 0 : spacing.lg,
        }}>
        {image ? (
          <>
            <Image
              source={{ uri: image.uri }}
              style={{ width: '100%', aspectRatio: 4 / 5, backgroundColor: theme.colors.card }}
              contentFit="cover"
              contentPosition={contentPosition}
            />
            <View style={{ gap: spacing.sm, padding: spacing.lg }}>
              <AppText tone="muted">
                {image.fileName || 'Selected image'} {image.width && image.height ? `• ${image.width}x${image.height}` : ''}
              </AppText>
              {statusMessage ? <AppText tone="muted">{statusMessage}</AppText> : null}
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <ActionPill fullWidth icon="image" label={isPicking ? 'Replacing...' : 'Replace'} onPress={onPick} />
                {onTakePhoto ? <ActionPill fullWidth icon="camera" label={isPicking ? 'Opening camera...' : cameraLabel} onPress={onTakePhoto} /> : null}
                <ActionPill fullWidth icon="trash" label="Remove" onPress={onRemove} />
              </View>
            </View>
          </>
        ) : (
          <>
            <View style={{ gap: spacing.xs }}>
              <AppText variant="title">Add image</AppText>
              {futureCameraHint ? <AppText tone="muted">{futureCameraHint}</AppText> : null}
              {statusMessage ? <AppText tone="muted">{statusMessage}</AppText> : null}
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <ActionPill fullWidth icon="image" label={isPicking ? 'Opening...' : pickLabel} onPress={onPick} />
              {onTakePhoto ? <ActionPill fullWidth icon="camera" label={isPicking ? 'Opening camera...' : cameraLabel} onPress={onTakePhoto} /> : null}
            </View>
          </>
        )}
      </View>
    </FormField>
  );
}
