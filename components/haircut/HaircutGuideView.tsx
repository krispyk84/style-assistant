import { Image } from 'expo-image';
import { useState, type PropsWithChildren } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import type { HaircutAngleShots, HaircutGuideResponse, HaircutOption } from '@/types/api';

type HaircutGuideViewProps = {
  option: HaircutOption;
  guide: HaircutGuideResponse;
  angleShots: HaircutAngleShots | null;
  isLoadingAngleShots: boolean;
  angleShotsError: string | null;
  isSaved: boolean;
  isSaving: boolean;
  onSave: () => void;
  onUnsave: () => void;
  /** Hidden during the ViewShot capture used for "Save to Photos"/"Share" — an
   * app-only control has no place baked into the exported barber-guide image. */
  hideSaveButton?: boolean;
};

function Section({ title, children }: PropsWithChildren<{ title: string }>) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="eyebrow" style={{ color: theme.colors.accent }}>{title}</AppText>
      {children}
    </View>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <View style={{ gap: 4 }}>
      {items.map((item) => (
        <AppText key={item} variant="secondaryBody">{'•  '}{item}</AppText>
      ))}
    </View>
  );
}

type PhotoTile = { key: string; label: string; option: HaircutOption | null };

// Square tiles, contain (never crop) — the generated image's real dimensions
// aren't guaranteed to match a square exactly, and cropping was cutting into
// the subject off-center. contain always shows the whole image, at the cost
// of a small letterbox margin if the source isn't quite square.
function AnglePhoto({ label, option, selected, onPress }: { label: string; option: HaircutOption | null; selected: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  const ready = option?.status === 'ready' && !!option.imageUrl;
  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled: !ready }}
      onPress={ready ? onPress : undefined}
      style={{ flex: 1, gap: 4 }}>
      <View
        style={{
          aspectRatio: 1,
          backgroundColor: theme.colors.card,
          borderRadius: radius.lg,
          borderWidth: selected ? 2 : 0,
          borderColor: theme.colors.accent,
          overflow: 'hidden',
          width: '100%',
        }}>
        {ready ? (
          <Image contentFit="contain" source={{ uri: option!.imageUrl! }} style={{ height: '100%', width: '100%' }} />
        ) : option?.status === 'failed' ? (
          <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
            <AppIcon color={theme.colors.subtleText} name="warning" size={18} />
          </View>
        ) : (
          <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
            <VestureOrbit size="small" accessibilityLabel={`Loading ${label} angle`} />
          </View>
        )}
      </View>
      <AppText variant="caption" tone={selected ? undefined : 'subtle'} style={{ textAlign: 'center' }}>{label}</AppText>
    </PressableScale>
  );
}

export function HaircutGuideView({ option, guide, angleShots, isLoadingAngleShots, angleShotsError, isSaved, isSaving, onSave, onUnsave, hideSaveButton = false }: HaircutGuideViewProps) {
  const { theme } = useTheme();
  const photos: PhotoTile[] = [
    { key: 'front', label: 'Front', option },
    { key: 'top', label: 'Top', option: angleShots?.top ?? null },
    { key: 'side', label: 'Side', option: angleShots?.side ?? null },
    { key: 'back', label: 'Back', option: angleShots?.back ?? null },
  ];
  const [selectedKey, setSelectedKey] = useState('front');
  const { open: openImmersiveViewer } = useImmersiveViewer();
  const selectedPhoto = photos.find((photo) => photo.key === selectedKey) ?? photos[0]!;
  const mainReady = selectedPhoto.option?.status === 'ready' && !!selectedPhoto.option.imageUrl;

  // Fullscreen viewing goes through the shared Immersive Outfit Viewer
  // (R5 dedup — no second fullscreen viewer). The viewer pages through
  // everything it is given, so only ready angles become looks (the old
  // modal's ready-only skip logic lives here, at the call site). Swiping
  // updates the selected angle, same as the old modal's arrows did, so
  // closing the viewer leaves the swiped-to angle selected.
  // Note the viewer's chrome is outfit-shaped: its footer "Outfit details"
  // has no destination for a haircut angle, so tapping it just dismisses
  // (resolveOutfitDetailsDestination degrades to dismiss with no
  // detailHref); the detail title/subtitle below at least make the chrome
  // read as this haircut, not an outfit.
  function openFullscreen() {
    const readyPhotos = photos.filter((photo) => photo.option?.status === 'ready' && !!photo.option.imageUrl);
    if (!readyPhotos.length) return;
    const initialIndex = Math.max(0, readyPhotos.findIndex((photo) => photo.key === selectedKey));
    openImmersiveViewer({
      looks: readyPhotos.map((photo) => ({
        id: photo.key,
        imageUrl: photo.option!.imageUrl!,
        accessibilityLabel: `${photo.label} angle`,
        detail: { title: option.styleLabel, subtitle: `${photo.label} angle` },
      })),
      initialIndex,
      onIndexChange: (index) => {
        const photo = readyPhotos[index];
        if (photo) setSelectedKey(photo.key);
      },
    });
  }

  return (
    <View style={{ alignSelf: 'center', backgroundColor: theme.colors.background, gap: spacing.lg, padding: spacing.lg, width: 360 }}>
      <View style={{ alignItems: 'center', gap: 2 }}>
        <AppText tone="muted" variant="eyebrow">HAIRCUT GUIDE</AppText>
        <AppText variant="pageTitle" style={{ textAlign: 'center' }}>{option.styleLabel}</AppText>
      </View>

      {mainReady ? (
        <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel="View photo fullscreen" onPress={openFullscreen}>
          <View style={{ aspectRatio: 1, backgroundColor: theme.colors.card, borderRadius: radius.lg, overflow: 'hidden', width: '100%' }}>
            <Image contentFit="contain" source={{ uri: selectedPhoto.option!.imageUrl! }} style={{ height: '100%', width: '100%' }} />
          </View>
        </PressableScale>
      ) : null}

      {angleShots || isLoadingAngleShots ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {photos.map((photo) => (
            <AnglePhoto
              key={photo.key}
              label={photo.label}
              option={photo.option}
              selected={photo.key === selectedKey}
              onPress={() => setSelectedKey(photo.key)}
            />
          ))}
        </View>
      ) : angleShotsError ? (
        <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>{angleShotsError}</AppText>
      ) : null}

      {hideSaveButton ? null : (
        <PrimaryButton
          label={isSaved ? 'Saved' : 'Save Haircut'}
          onPress={isSaved ? onUnsave : onSave}
          variant={isSaved ? 'secondary' : 'primary'}
          disabled={isSaving}
        />
      )}

      <Section title="THE LOOK">
        <AppText variant="secondaryBody">{guide.theLook}</AppText>
      </Section>

      <Section title="WHAT TO ASK FOR">
        <BulletList items={guide.whatToAskFor} />
      </Section>

      <Section title="CUT DETAILS">
        <BulletList items={guide.cutDetails} />
      </Section>

      <Section title="STYLING TIPS">
        <BulletList items={guide.stylingTips} />
      </Section>

      <Section title="WHAT TO AVOID">
        <BulletList items={guide.whatToAvoid} />
      </Section>

      <Section title="MAINTENANCE">
        <AppText variant="secondaryBody">{guide.maintenance}</AppText>
      </Section>

      <Section title="PRODUCTS">
        <BulletList items={guide.products} />
      </Section>
    </View>
  );
}
