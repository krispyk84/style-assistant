import { useMemo, useState } from 'react';
import { Switch, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { WardrobeManagerSheet } from '@/components/closet/WardrobeManagerSheet';
import { WardrobePickerSheet } from '@/components/closet/WardrobePickerSheet';
import { WardrobeSelector } from '@/components/closet/WardrobeSelector';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useWardrobes } from '@/hooks/use-wardrobes';
import { evaluateClosetReadiness } from '@/lib/closet-readiness';
import { formatTierLabel } from '@/lib/outfit-utils';
import { LOOK_TIER_OPTIONS, type LookTierSlug } from '@/types/look-request';
import { PreferencesSection } from './PreferencesSection';
import { StartingPiecesSection } from './StartingPiecesSection';
import type { useCreateLookRequestForm } from './useCreateLookRequestForm';
import type { useStartingPieces } from './useStartingPieces';

export type CreateLookRequestFormViewProps = {
  startingPieces: ReturnType<typeof useStartingPieces>;
  lookForm: ReturnType<typeof useCreateLookRequestForm>;
  /** Set only when launched to swap a trip day's outfit — the tier is already decided by that day, so the picker becomes a static label instead of a choice, and "Number of looks" is hidden since it's fixed at 3. */
  lockedTier?: LookTierSlug;
  /** Opens Help Me Pick (a stylist chooses a starting piece from the closet). */
  onHelpMePick?: () => void;
};

export function CreateLookRequestFormView({ startingPieces, lookForm, lockedTier, onHelpMePick }: CreateLookRequestFormViewProps) {
  const { theme } = useTheme();
  const {
    selectedTiers, tierError, toggleTier,
    closetOnly, toggleClosetOnly,
    collectionId, selectCollection,
    lookCount, setLookCount,
  } = lookForm;

  const isClosetReady = useMemo(() => evaluateClosetReadiness(startingPieces.closetItems).ready, [startingPieces.closetItems]);

  // Wardrobe picker (C04) — the parent owns the choice, this view owns the
  // sheet state. Selecting a wardrobe forces closet-only on (hook rule);
  // the picker only appears once closet-only is on.
  const { wardrobes, isLoading: wardrobesLoading } = useWardrobes();
  const [pickerVisible, setPickerVisible] = useState(false);
  const [managerVisible, setManagerVisible] = useState(false);

  return (
    <View style={{ gap: spacing.xl }}>

      {/* "Help me choose" is gated on closet readiness (≥10 items, ≥3 tops,
          ≥2 bottoms, ≥2 footwear) — the old Closet entry gated on ≥10
          eligible pieces; readiness is the stricter, already-computed check
          this form uses for closet-only pairing. */}
      <StartingPiecesSection form={startingPieces} onHelpMePick={isClosetReady ? onHelpMePick : undefined} />

      {/* Formality */}
      <View style={{ gap: spacing.md }}>
        <AppText variant="sectionHeading">Formality.</AppText>
        {lockedTier ? (
          <View
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.subtleSurface,
              borderRadius: radius.md,
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.md,
            }}>
            <AppText>{formatTierLabel(lockedTier)}</AppText>
            <AppText variant="metadata" tone="muted">Matches this day</AppText>
          </View>
        ) : (
          <View>
            {LOOK_TIER_OPTIONS.map((tier, index) => {
              const isSelected = selectedTiers.includes(tier);
              return (
                <PressableScale
                  key={tier}
                  accessibilityLabel={formatTierLabel(tier)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isSelected }}
                  onPress={() => toggleTier(tier)}
                  scaleOnPress={false}
                  style={{
                    alignItems: 'center',
                    borderTopColor: theme.colors.border,
                    borderTopWidth: index === 0 ? 0 : 1,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingVertical: spacing.md,
                  }}>
                  <AppText>{formatTierLabel(tier)}</AppText>
                  <AppIcon
                    color={isSelected ? theme.colors.accent : theme.colors.mutedText}
                    name={isSelected ? 'check-circle' : 'circle'}
                    size={20}
                  />
                </PressableScale>
              );
            })}
          </View>
        )}
        {tierError ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{tierError}</AppText> : null}
      </View>

      {/* Number of looks */}
      {!lockedTier ? (
        <View style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading">Number of looks.</AppText>
          {selectedTiers.length === 1 ? (
            <SegmentedControl
              options={['1', '2', '3']}
              value={String(lookCount)}
              onChange={(value) => setLookCount(Number(value) as 1 | 2 | 3)}
            />
          ) : (
            <AppText tone="muted">
              {selectedTiers.length === 0
                ? 'Select at least one formality.'
                : `One look per selected formality — ${selectedTiers.length} looks total.`}
            </AppText>
          )}
        </View>
      ) : null}

      {/* Closet-only pairing */}
      {isClosetReady ? (
        <View style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading">Closet-only pairing.</AppText>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText style={{ flex: 1, paddingRight: spacing.md }}>Pair with my closet only</AppText>
            <Switch
              accessibilityLabel="Pair with my closet only"
              onValueChange={toggleClosetOnly}
              trackColor={{ false: theme.colors.border, true: theme.colors.accent }}
              value={closetOnly}
            />
          </View>
          {/* Wardrobe scope — only once closet-only is on. A wardrobe choice
              is per-brief and never remembered (see the hook). */}
          {closetOnly ? (
            <WardrobeSelector
              label="Use pieces from"
              value={collectionId ?? null}
              wardrobes={wardrobes}
              isLoading={wardrobesLoading}
              onPress={() => setPickerVisible(true)}
            />
          ) : null}
        </View>
      ) : null}

      <PreferencesSection lookForm={lookForm} />

      {pickerVisible ? (
        <WardrobePickerSheet
          mode="browse"
          value={collectionId ?? null}
          onSelect={(id) => selectCollection(id)}
          onClose={() => setPickerVisible(false)}
          onManageWardrobes={() => { setPickerVisible(false); setManagerVisible(true); }}
        />
      ) : null}
      {managerVisible ? (
        <WardrobeManagerSheet onClose={() => setManagerVisible(false)} />
      ) : null}
    </View>
  );
}
