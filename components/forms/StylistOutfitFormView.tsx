import { useState } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { ClosetPickerModal } from '@/components/closet/closet-picker-modal';
import { AnchorOutsideWardrobeNote } from '@/components/closet/wardrobe/AnchorOutsideWardrobeNote';
import { PressableScale } from '@/components/ui/pressable-scale';
import { SelectionSheet, type SelectionSheetOption } from '@/components/ui/selection-sheet';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { ClosetSourcingState } from '@/lib/generation-commitment';
import { formatTierLabel } from '@/lib/outfit-utils';
import { STYLISTS } from '@/lib/stylists';
import { LOOK_TIER_OPTIONS, type LookTierSlug } from '@/types/look-request';
import { AnchorItemCard } from './AnchorItemCard';
import { ClosetSourcingSection } from './ClosetSourcingSection';
import { StylistPicker } from './StylistPicker';
import { StylistBriefInput } from './StylistBriefInput';
import type { useAnchorItemsForm } from './useAnchorItemsForm';
import { STYLIST_OCCASION_OPTIONS, type StylistOccasion, type useStylistOutfitForm } from './useStylistOutfitForm';

const MAX_PIECES = 5;

export type StylistOutfitFormViewProps = {
  anchorForm: ReturnType<typeof useAnchorItemsForm>;
  stylistForm: ReturnType<typeof useStylistOutfitForm>;
  /** The resolved closet-only state (D03/#52) — computed and submitted by the container. */
  sourcing: ClosetSourcingState;
  submitError: string | null;
};

type FormalityValue = 'stylist' | LookTierSlug;
type OccasionValue = StylistOccasion;

// Ask a stylist — the conversational brief (Package 03). Section structure
// and headings match Style a piece wherever the concept is shared
// (Starting pieces. / Your wardrobe.); the rest is deliberately lighter:
// occasion and formality are two optional rows, not the full form (#53d).
// The primary action and its inline summary live in the container's
// pinned footer.

export function StylistOutfitFormView({ anchorForm, stylistForm, sourcing, submitError }: StylistOutfitFormViewProps) {
  const { theme } = useTheme();
  const {
    anchorItems,
    anchorError,
    showAddToClosetCheckbox,
    shouldAddAnchorToCloset,
    closetItems,
    showAllCloset,
    toggleShowAllCloset,
    wardrobeName,
    isAnchorOutsideWardrobe,
    acknowledgedOutsideWardrobe,
    acknowledgeOutsideWardrobe,
    closetPickerVisible,
    populatedAnchorItems,
    updateAnchorItem,
    addAnchorItem,
    removeAnchorItem,
    handlePickFromCloset,
    toggleShouldAddAnchorToCloset,
    handleClosetItemSelected,
    handleClosetPickerClose,
  } = anchorForm;
  const {
    stylistId, stylistBrief, closetOnly, collectionId, formality, occasion,
    stylistError, briefError, selectStylist, updateBrief, toggleClosetOnly, selectCollection, setFormality, setOccasion,
  } = stylistForm;
  const [openSheet, setOpenSheet] = useState<'formality' | 'occasion' | null>(null);

  const selectedStylist = STYLISTS.find((s) => s.id === stylistId) ?? null;
  const stylistDecides = `Let ${selectedStylist?.name ?? 'your stylist'} decide`;
  const formalityOptions: SelectionSheetOption<FormalityValue>[] = [
    { value: 'stylist', label: stylistDecides },
    ...LOOK_TIER_OPTIONS.map((tier) => ({ value: tier, label: formatTierLabel(tier) })),
  ];
  const occasionOptions: SelectionSheetOption<OccasionValue>[] = STYLIST_OCCASION_OPTIONS.map((value) => ({ value, label: value }));

  // #53a: the count reflects pieces actually given, and only once there is
  // one — never "1/5" against an empty card. Another card is offered only
  // once every existing card has content, so an empty card is never stacked.
  const populatedCount = populatedAnchorItems.length;
  const canAddAnother = populatedCount === anchorItems.length && anchorItems.length < MAX_PIECES;

  return (
    <View style={{ gap: spacing.xl }}>
      {/* Starting pieces — the pieces the stylist builds around. */}
      <View style={{ gap: spacing.md }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="sectionHeading">Starting pieces.</AppText>
          {populatedCount > 0 ? (
            <AppText variant="metadata" tone="subtle" testID="starting-piece-count">{`${populatedCount}/${MAX_PIECES}`}</AppText>
          ) : null}
        </View>

        {anchorItems.map((item, index) => (
          <AnchorItemCard
            key={item.id}
            item={item}
            isPrimary={index === 0}
            removable={index > 0}
            onChange={updateAnchorItem}
            onRemove={() => removeAnchorItem(item.id)}
            onPickFromCloset={closetItems.length > 0 ? () => handlePickFromCloset(item.id) : undefined}
            showSaveToCloset={index === 0 && showAddToClosetCheckbox}
            saveToCloset={shouldAddAnchorToCloset}
            onToggleSaveToCloset={toggleShouldAddAnchorToCloset}
          />
        ))}

        {anchorError ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{anchorError}</AppText> : null}

        {isAnchorOutsideWardrobe && wardrobeName ? (
          <AnchorOutsideWardrobeNote
            wardrobeName={wardrobeName}
            acknowledged={acknowledgedOutsideWardrobe}
            onToggle={acknowledgeOutsideWardrobe}
          />
        ) : null}

        {canAddAnother ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Add another piece"
            onPress={addAnchorItem}
            style={{
              alignItems: 'center',
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderStyle: 'dashed',
              borderWidth: 1,
              flexDirection: 'row',
              gap: spacing.xs,
              justifyContent: 'center',
              paddingVertical: spacing.md,
            }}>
            <AppIcon color={theme.colors.mutedText} name="add" size={16} />
            <AppText tone="muted">Add another piece</AppText>
          </PressableScale>
        ) : null}
      </View>

      <ClosetPickerModal
        visible={closetPickerVisible}
        items={closetItems}
        onSelect={handleClosetItemSelected}
        onClose={handleClosetPickerClose}
        categoryFilter="rows"
        scopedWardrobeName={!showAllCloset ? wardrobeName : null}
        onShowAllCloset={wardrobeName && !showAllCloset ? toggleShowAllCloset : undefined}
      />

      {/* Your stylist — portraits and descriptions unchanged (DNT-R5). */}
      <View style={{ gap: spacing.md }}>
        <AppText variant="sectionHeading">Your stylist.</AppText>
        <StylistPicker selectedId={stylistId} onSelect={selectStylist} />
        {stylistError ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{stylistError}</AppText> : null}
      </View>

      {/* Your brief — the conversational core (required). */}
      <View style={{ gap: spacing.sm }}>
        <StylistBriefInput value={stylistBrief} onChangeText={updateBrief} stylist={selectedStylist} />
        {briefError ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{briefError}</AppText> : null}
      </View>

      {/* Occasion and formality — optional structured guidance (#53d),
          two property rows (the Preferences Season-row pattern), not the
          full Style a piece form. Unset means the stylist decides. */}
      <View style={{ gap: spacing.sm }}>
        <View style={{ alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="sectionHeading">Occasion and formality.</AppText>
          <AppText variant="metadata" tone="subtle">Optional</AppText>
        </View>
        <View>
          <GuidanceRow
            label="Occasion"
            value={occasion ?? 'Any'}
            onPress={() => setOpenSheet('occasion')}
          />
          <GuidanceRow
            label="Formality"
            value={formality ? formatTierLabel(formality) : stylistDecides}
            onPress={() => setOpenSheet('formality')}
            divided
          />
        </View>
      </View>

      {/* Your wardrobe — closet-only + scope, never silent (D03; O-12). */}
      <ClosetSourcingSection
        sourcing={sourcing}
        closetOnly={closetOnly}
        onToggleClosetOnly={toggleClosetOnly}
        collectionId={collectionId}
        onSelectCollection={selectCollection}
      />

      {submitError ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{submitError}</AppText> : null}

      {openSheet === 'occasion' ? (
        <SelectionSheet
          title="Occasion"
          options={occasionOptions}
          value={occasion ?? undefined}
          onSelect={(next) => setOccasion(next ?? null)}
          onClose={() => setOpenSheet(null)}
        />
      ) : null}
      {openSheet === 'formality' ? (
        <SelectionSheet
          title="Formality"
          options={formalityOptions}
          value={formality ?? 'stylist'}
          onSelect={(next) => setFormality(!next || next === 'stylist' ? null : next)}
          onClose={() => setOpenSheet(null)}
        />
      ) : null}
    </View>
  );
}

function GuidanceRow({ label, value, onPress, divided = false }: { label: string; value: string; onPress: () => void; divided?: boolean }) {
  const { theme } = useTheme();
  return (
    <PressableScale
      accessibilityLabel={`${label}, ${value}`}
      accessibilityRole="button"
      onPress={onPress}
      scaleOnPress={false}
      style={{
        alignItems: 'center',
        borderTopColor: theme.colors.border,
        borderTopWidth: divided ? 1 : 0,
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: spacing.md,
      }}>
      <AppText>{label}</AppText>
      <View style={{ alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: spacing.xs, paddingLeft: spacing.md }}>
        <AppText tone="muted" style={{ flexShrink: 1, textAlign: 'right' }}>{value}</AppText>
        <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
      </View>
    </PressableScale>
  );
}
