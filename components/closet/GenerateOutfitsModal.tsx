import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { GenerationConfirmSheet } from '@/components/generation/GenerationConfirmSheet';
import { WardrobePickerSheet } from '@/components/closet/WardrobePickerSheet';
import { WardrobeSelector } from '@/components/closet/WardrobeSelector';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useWardrobes } from '@/hooks/use-wardrobes';
import { buildGenerateOutfitsHref } from '@/lib/closet-outfits-route';
import { buildGenerationSummary, evaluateGenerationTriggers } from '@/lib/generation-commitment';
import { formatTierLabel } from '@/lib/outfit-utils';
import { LOOK_TIER_OPTIONS } from '@/types/look-request';
import type { useGenerateOutfits } from './useGenerateOutfits';

// The preferences field's text takes the `body` role's family/size, the
// same pattern the shared TextInput uses. The shared TextInput itself is
// single-line shaped (row layout, no minHeight), so the multiline 88pt
// preferences field keeps the bare RN TextInput with role-derived sizing.
const INPUT_TEXT = textRoleStyle('body');

// ── Build from closet — configuration ────────────────────────────────────────
//
// The Wardrobe Edit, Part I.2: a refined, native-feeling bottom sheet —
// plain selection rows with a discreet checkmark (not oversized rounded
// cards with decorative icons), a compact segmented count selector, and a
// collapsible preferences field shown only when the user wants it.
//
// Presented through the shared BottomSheetModal (Phase 02A contract), which
// owns the motion tokens, Reduce Motion, drag-to-dismiss, safe-area insets,
// keyboard avoidance and backdrop. Navigation runs immediately after
// `close()`, exactly as the old centered dialog did — the destination is a
// pushed screen, not a modal stacked over this sheet, so there is no
// stacking risk to defer around (the CreateSheet deferral exists for its
// modal destination). The old centered dialog's 440pt maxWidth is gone;
// the canonical sheet is full-width.

type GenerateOutfitsModalProps = {
  hook: ReturnType<typeof useGenerateOutfits>;
};

export function GenerateOutfitsModal({ hook }: GenerateOutfitsModalProps) {
  const { theme } = useTheme();
  const { isOpen, close, formality, setFormality, count, setCount, additionalDetails, setAdditionalDetails, collectionId, setCollectionId } = hook;
  const [isPreferencesExpanded, setIsPreferencesExpanded] = useState(false);

  // Wardrobe picker (C04) — the hook owns the choice, this modal owns the
  // sheet state.
  const { wardrobes, isLoading: wardrobesLoading } = useWardrobes();
  const [pickerVisible, setPickerVisible] = useState(false);
  // Defect fix: this sheet and the picker/manager sheet were rendered as
  // SIBLINGS while both stayed "open" — `isOpen` never changed when
  // `pickerVisible` flipped true, so the picker's own BottomSheetModal (a
  // second, separate RN core `Modal`/native window) mounted ON TOP of this
  // sheet's still-visible one. Two simultaneously-open core Modals is
  // exactly the pattern this codebase's own CreateSheet → handoff
  // deliberately avoids (see CreateSheet.tsx's `pendingActionRef` +
  // `onDismissed`) — the tap never reached the picker because the whole
  // feature was one Modal layer too deep. `mainSheetVisible` makes this
  // sheet hide FIRST (its own exit animation playing out fully, confirmed
  // via `onDismissed`) before the picker/manager ever mounts, then
  // reverses on the way back — never two native Modals open at once.
  const [mainSheetVisible, setMainSheetVisible] = useState(true);
  const pendingAfterMainDismissRef = useRef<(() => void) | null>(null);

  function handleMainSheetDismissed() {
    const action = pendingAfterMainDismissRef.current;
    pendingAfterMainDismissRef.current = null;
    action?.();
  }

  function openWardrobePicker() {
    pendingAfterMainDismissRef.current = () => setPickerVisible(true);
    setMainSheetVisible(false);
  }

  // A fresh open of the whole feature always starts on the main sheet,
  // regardless of whatever state a previous session left behind.
  useEffect(() => {
    if (isOpen) {
      pendingAfterMainDismissRef.current = null;
      setMainSheetVisible(true);
      setPickerVisible(false);
    }
  }, [isOpen]);


  // D01 commitment boundary (Package 02, #47). Build from closet draws only
  // on owned pieces by construction (closet-only is always on, so T2 never
  // applies) and never regenerates over a saved look (no T3); T1 applies
  // whenever the chosen count is above the default of 3.
  const pendingRequest = { lookCount: count, closetOnly: true, regeneratesSavedLook: false };
  const triggers = evaluateGenerationTriggers(pendingRequest);
  const summary = buildGenerationSummary({ ...pendingRequest, mode: 'build-from-closet' });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const primaryLabel = `Create ${count} look${count === 1 ? '' : 's'}`;

  // Synchronous double-submit guard: one logical request per opening of
  // this sheet. `close()` alone doesn't stop a second tap landing before
  // the sheet re-renders, and each push mounts a fresh results screen
  // with its own in-flight refs. Re-armed every time the sheet opens.
  const submittedRef = useRef(false);
  useEffect(() => {
    if (isOpen) submittedRef.current = false;
  }, [isOpen]);

  function handlePrimaryPress() {
    if (submittedRef.current || confirmOpen) return;
    if (triggers.length > 0) {
      setConfirmOpen(true);
      return;
    }
    handleGenerate();
  }

  function handleGenerate() {
    if (submittedRef.current) return;
    submittedRef.current = true;
    close();
    router.push(buildGenerateOutfitsHref(formality, additionalDetails, count, collectionId));
  }

  // Cross-link into Build Around a Piece — pre-sets closetOnly so that flow's
  // own "Pair only items from my closet" mode is already on, keeping this
  // sentence's "entirely from your closet" promise true (see
  // backend/src/modules/outfits/outfits.service.ts's closetOnly-constrained
  // generation path, which is a hard shortlist constraint, not a soft
  // preference). Mirrors handleGenerate's close-then-navigate pattern so no
  // modal is left stacked underneath the new screen.
  function handleBuildAroundPiece() {
    close();
    router.push({ pathname: '/create-look', params: { closetOnly: 'true', fresh: String(Date.now()) } });
  }

  return (
    <>
    <BottomSheetModal
      visible={isOpen && mainSheetVisible}
      onClose={close}
      onDismissed={handleMainSheetDismissed}
      maxHeight="88%"
      accessibilityLabel="Build from closet">
      <ScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="itemTitle">Build from closet.</AppText>
          <PressableScale
            scaleOnPress={false}
            hitSlop={11}
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={close}
            style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }}>
            <AppIcon color={theme.colors.mutedText} name="close" size={22} />
          </PressableScale>
        </View>

        {/* Formality — plain selection rows, a discreet checkmark on the selected value */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="label" tone="muted">Formality</AppText>
          <View>
            {LOOK_TIER_OPTIONS.map((tier, index) => {
              const isSelected = formality === tier;
              return (
                <PressableScale
                  key={tier}
                  scaleOnPress={false}
                  accessibilityRole="button"
                  accessibilityLabel={formatTierLabel(tier)}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setFormality(tier)}
                  style={{
                    alignItems: 'center',
                    borderTopColor: theme.colors.border,
                    borderTopWidth: index === 0 ? 0 : 1,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingVertical: spacing.md,
                  }}>
                  <AppText>{formatTierLabel(tier)}</AppText>
                  {isSelected ? <AppIcon color={theme.colors.accent} name="check" size={18} /> : null}
                </PressableScale>
              );
            })}
          </View>
        </View>

        {/* Number of looks */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="label" tone="muted">Number of looks</AppText>
          <SegmentedControl options={['1', '3', '5']} value={String(count)} onChange={(v) => setCount(Number(v) as 1 | 3 | 5)} />
        </View>

        {/* Wardrobe scope (C04) — which pieces the looks are built from. */}
        <WardrobeSelector
          label="Use pieces from"
          value={collectionId ?? null}
          wardrobes={wardrobes}
          isLoading={wardrobesLoading}
          onPress={openWardrobePicker}
        />

        {/* Preferences — collapsible, optional */}
        <View style={{ gap: spacing.md }}>
          <PressableScale
            scaleOnPress={false}
            accessibilityRole="button"
            accessibilityState={{ expanded: isPreferencesExpanded }}
            accessibilityLabel={isPreferencesExpanded ? 'Collapse preferences' : 'Expand preferences'}
            onPress={() => setIsPreferencesExpanded((v) => !v)}
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
              <AppText variant="label" tone="muted">Preferences</AppText>
              {additionalDetails.trim() && !isPreferencesExpanded ? (
                <View style={{ backgroundColor: theme.colors.accent, borderRadius: radius.pill, height: 6, width: 6 }} />
              ) : null}
            </View>
            <AppIcon color={theme.colors.subtleText} name={isPreferencesExpanded ? 'chevron-up' : 'chevron-down'} size={16} />
          </PressableScale>
          {isPreferencesExpanded ? (
            <View style={{ gap: spacing.sm }}>
              <AppText variant="secondaryBody" tone="muted">
                e.g. include a sport coat, avoid suede, something for a client lunch.{' '}
                <Text
                  accessibilityRole="link"
                  onPress={handleBuildAroundPiece}
                  style={{ color: theme.colors.accent, fontFamily: theme.fonts.sansMedium, textDecorationLine: 'underline' }}>
                  Start with a specific piece
                </Text>{' '}
                instead.
              </AppText>
              <TextInput
                multiline
                autoCapitalize="sentences"
                onChangeText={setAdditionalDetails}
                placeholder="e.g. no necktie"
                placeholderTextColor={theme.colors.subtleText}
                maxLength={500}
                style={{
                  backgroundColor: theme.colors.background,
                  borderColor: theme.colors.border,
                  borderRadius: radius.sm,
                  borderWidth: 1,
                  color: theme.colors.text,
                  fontFamily: INPUT_TEXT.fontFamily,
                  fontSize: INPUT_TEXT.fontSize,
                  minHeight: 88,
                  paddingHorizontal: spacing.md,
                  paddingTop: spacing.md,
                  textAlignVertical: 'top',
                }}
                value={additionalDetails}
              />
            </View>
          ) : null}
        </View>

        {/* D01 inline summary — what + how many, nothing about cost. */}
        <View style={{ gap: spacing.sm }}>
          <AppText variant="secondaryBody" tone="muted" testID="generation-footer-note">{summary}</AppText>
          <PrimaryButton label={primaryLabel} onPress={handlePrimaryPress} />
        </View>
      </ScrollView>
    </BottomSheetModal>
    {/* The picker sheet is a sibling of the parent modal, not a child of its
        scroll content — it's its own native Modal window, and a child
        would unmount with the parent mid-presentation. Rendered only once
        the main sheet has fully hidden (mainSheetVisible false, reached
        via openWardrobePicker above) — never alongside it. Its `onClose`
        fires only once it has fully dismissed (wired to its internal
        BottomSheetModal's `onDismissed`, not a raw tap), so reinstating
        `mainSheetVisible` here never overlaps with a still-leaving sheet.
        `purpose="generation-scope"` (Package 02, #42): sourcing rows only —
        this selector never offers New wardrobe / Manage wardrobes, which
        stay reachable only from Closet's own wardrobe picker. */}
    {pickerVisible ? (
      <WardrobePickerSheet
        mode="browse"
        value={collectionId ?? null}
        onSelect={(id) => setCollectionId(id)}
        onClose={() => { setPickerVisible(false); setMainSheetVisible(true); }}
        purpose="generation-scope"
      />
    ) : null}
    {confirmOpen ? (
      <GenerationConfirmSheet
        summary={summary}
        triggers={triggers}
        confirmLabel={primaryLabel}
        onConfirm={handleGenerate}
        onClose={() => setConfirmOpen(false)}
      />
    ) : null}
    </>
  );
}
