import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Image } from 'expo-image';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { STYLISTS, type StylistId } from '@/lib/stylists';
import type { SecondOpinionSubject } from '@/types/api';
import { StylistOpinionResultView } from './StylistOpinionResultView';
import { useSecondOpinionRequest } from './useSecondOpinionRequest';

// ── Types ──────────────────────────────────────────────────────────────────────

export type StylistChooserModalProps = {
  visible: boolean;
  subject: SecondOpinionSubject;
  onClose: () => void;
};

// ── Component ──────────────────────────────────────────────────────────────────
//
// Presented through the shared BottomSheetModal (Phase 02A contract; the
// 02C decision for this sheet), which owns the motion tokens, Reduce
// Motion, drag-to-dismiss, safe-area insets and backdrop. The old centered
// dialog (Modal + fade + 440pt maxWidth card, radius 28) is gone; the
// pixel-based maxHeight note went with it — the sheet is a View-based
// presentation, so the percentage maxHeight bounds the ScrollView
// correctly (the closet-picker-modal pattern).

export function StylistChooserModal({ visible, subject, onClose }: StylistChooserModalProps) {
  const { theme } = useTheme();
  const [selectedId, setSelectedId] = useState<StylistId | null>(null);

  const { isLoading, result, errorMessage, handleGetOpinion, clearResult } = useSecondOpinionRequest();

  const selectedStylist = STYLISTS.find((s) => s.id === selectedId) ?? null;

  function handleClose() {
    clearResult();
    setSelectedId(null);
    onClose();
  }

  function handleReset() {
    clearResult();
    setSelectedId(null);
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={handleClose}
      maxHeight="88%"
      accessibilityLabel="Second opinion">
      <ScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg }}>

        {/* Header */}
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ gap: 2 }}>
            <AppText variant="itemTitle">Second Opinion</AppText>
            <AppText variant="secondaryBody" tone="muted">Choose your stylist</AppText>
          </View>
          <PressableScale
            scaleOnPress={false}
            hitSlop={11}
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={handleClose}
            style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }}>
            <AppIcon color={theme.colors.mutedText} name="close" size={22} />
          </PressableScale>
        </View>

        {result ? (
          <StylistOpinionResultView result={result} onReset={handleReset} />
        ) : (
          <>
            {/* Stylist cards */}
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              {STYLISTS.map((stylist) => {
                const isSelected = selectedId === stylist.id;
                return (
                  <PressableScale
                    key={stylist.id}
                    scaleOnPress={false}
                    accessibilityRole="button"
                    accessibilityLabel={stylist.name}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setSelectedId(stylist.id)}
                    style={{
                      alignItems: 'center',
                      backgroundColor: isSelected ? theme.colors.card : theme.colors.background,
                      borderColor: isSelected ? theme.colors.accent : theme.colors.border,
                      borderRadius: radius.lg,
                      borderWidth: isSelected ? 2 : 1,
                      flex: 1,
                      gap: spacing.sm,
                      padding: spacing.md,
                    }}>
                    {/* Round headshot */}
                    <View
                      style={{
                        borderColor: isSelected ? theme.colors.accent : theme.colors.border,
                        borderRadius: radius.pill,
                        borderWidth: 2,
                        height: 96,
                        overflow: 'hidden',
                        width: 96,
                      }}>
                      <Image
                        contentFit="cover"
                        contentPosition="top"
                        source={stylist.image}
                        style={{ height: '100%', width: '100%' }}
                      />
                    </View>

                    {/* Name — first name only */}
                    <AppText variant="itemTitle" style={{ textAlign: 'center' }}>
                      {stylist.name}
                    </AppText>

                    {/* Keywords */}
                    <View style={{ alignItems: 'center', gap: 4 }}>
                      {stylist.keywords.map((kw) => (
                        <AppText
                          key={kw}
                          variant="caption"
                          tone="subtle"
                          style={{ textAlign: 'center' }}>
                          {kw}
                        </AppText>
                      ))}
                    </View>

                    {isSelected ? (
                      <AppIcon color={theme.colors.accent} name="check-circle" size={18} />
                    ) : (
                      <AppIcon color={theme.colors.border} name="circle" size={18} />
                    )}
                  </PressableScale>
                );
              })}
            </View>

            {errorMessage ? (
              <AppText variant="secondaryBody" style={{ color: theme.colors.danger, textAlign: 'center' }}>
                {errorMessage}
              </AppText>
            ) : null}

            {isLoading ? (
              <View style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md }}>
                <VestureOrbit size="small" accessibilityLabel="Getting second opinion" />
                <AppText variant="secondaryBody" tone="muted" style={{ textAlign: 'center' }}>
                  {selectedStylist?.name ?? 'Your stylist'} is considering the look.
                </AppText>
              </View>
            ) : (
              <PrimaryButton
                disabled={!selectedId}
                label={selectedId ? `Ask ${selectedStylist?.name}` : 'Select a stylist'}
                onPress={() => void handleGetOpinion({ selectedId: selectedId!, subject })}
              />
            )}
          </>
        )}
      </ScrollView>
    </BottomSheetModal>
  );
}
