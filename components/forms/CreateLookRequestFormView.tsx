import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import {
  STYLE_A_PIECE_MAX_LOOKS,
  lookCountOptionsUpTo,
  type ClosetSourcingState,
} from '@/lib/generation-commitment';
import { formatTierLabel } from '@/lib/outfit-utils';
import { LOOK_TIER_OPTIONS, type LookTierSlug } from '@/types/look-request';
import { ClosetSourcingSection } from './ClosetSourcingSection';
import { FormalityRows } from './FormalityRows';
import { PreferencesSection } from './PreferencesSection';
import { StartingPiecesSection } from './StartingPiecesSection';
import type { LookCount, useCreateLookRequestForm } from './useCreateLookRequestForm';
import type { useStartingPieces } from './useStartingPieces';

export type CreateLookRequestFormViewProps = {
  startingPieces: ReturnType<typeof useStartingPieces>;
  lookForm: ReturnType<typeof useCreateLookRequestForm>;
  /** Set only when launched to swap a trip day's outfit — the tier is already decided by that day, so the picker becomes a static label instead of a choice, and "Number of looks" is hidden since it's fixed at 3. */
  lockedTier?: LookTierSlug;
  /** The resolved closet-only state (D03/#52) — computed by the container, which also submits it. */
  sourcing: ClosetSourcingState;
  /** Opens Help Me Pick (a stylist chooses a starting piece from the closet). Omitted until the closet is ready. */
  onHelpMePick?: () => void;
};

const LOOK_COUNT_OPTIONS = lookCountOptionsUpTo(STYLE_A_PIECE_MAX_LOOKS);

export function CreateLookRequestFormView({ startingPieces, lookForm, lockedTier, sourcing, onHelpMePick }: CreateLookRequestFormViewProps) {
  const { theme } = useTheme();
  const {
    selectedTiers, tierError, toggleTier,
    closetOnly, toggleClosetOnly,
    collectionId, selectCollection,
    lookCount, setLookCount,
  } = lookForm;

  return (
    <View style={{ gap: spacing.xl }}>

      {/* "Help me choose" is gated on closet readiness (≥10 items, ≥3 tops,
          ≥2 bottoms, ≥2 footwear) by the container. */}
      <StartingPiecesSection form={startingPieces} onHelpMePick={onHelpMePick} />

      {/* Formality — the shared rows (Package 03, #55); multi-select here
          because each selected formality adds one look. */}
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
          <FormalityRows
            options={LOOK_TIER_OPTIONS.map((tier) => ({ value: tier, label: formatTierLabel(tier) }))}
            selected={selectedTiers}
            onPress={toggleTier}
            selectionMode="multiple"
          />
        )}
        {tierError ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{tierError}</AppText> : null}
      </View>

      {/* Number of looks — D02's 1/3/5 vocabulary, up to what this flow's
          generation path supports (3); the ceiling is stated, not hidden. */}
      {!lockedTier ? (
        <View style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading">Number of looks.</AppText>
          {selectedTiers.length === 1 ? (
            <View style={{ gap: spacing.sm }}>
              <SegmentedControl
                options={LOOK_COUNT_OPTIONS.map(String)}
                value={String(lookCount)}
                onChange={(value) => setLookCount(Number(value) as LookCount)}
              />
              <AppText variant="secondaryBody" tone="muted">
                {`Up to ${STYLE_A_PIECE_MAX_LOOKS} looks around a starting piece.`}
              </AppText>
            </View>
          ) : (
            <AppText tone="muted">
              {selectedTiers.length === 0
                ? 'Select at least one formality.'
                : `One look per selected formality — ${selectedTiers.length} looks total.`}
            </AppText>
          )}
        </View>
      ) : null}

      {/* Your wardrobe — closet-only + wardrobe scope, never silent (D03). */}
      <ClosetSourcingSection
        sourcing={sourcing}
        closetOnly={closetOnly}
        onToggleClosetOnly={toggleClosetOnly}
        collectionId={collectionId ?? null}
        onSelectCollection={selectCollection}
      />

      <PreferencesSection lookForm={lookForm} />
    </View>
  );
}
