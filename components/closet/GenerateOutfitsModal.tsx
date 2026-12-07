import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PrimaryButton } from '@/components/ui/primary-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { buildGenerateOutfitsHref } from '@/lib/closet-outfits-route';
import { formatTierLabel } from '@/lib/outfit-utils';
import { LOOK_TIER_OPTIONS } from '@/types/look-request';
import type { useGenerateOutfits } from './useGenerateOutfits';

// ── Build from closet — configuration ────────────────────────────────────────
//
// The Wardrobe Edit, Part I.2: a refined, native-feeling bottom sheet —
// plain selection rows with a discreet checkmark (not oversized rounded
// cards with decorative icons), a compact segmented count selector, and a
// collapsible preferences field shown only when the user wants it.

type GenerateOutfitsModalProps = {
  hook: ReturnType<typeof useGenerateOutfits>;
};

export function GenerateOutfitsModal({ hook }: GenerateOutfitsModalProps) {
  const { theme } = useTheme();
  const { height: screenHeight } = useWindowDimensions();
  const { isOpen, close, formality, setFormality, count, setCount, additionalDetails, setAdditionalDetails } = hook;
  const [isPreferencesExpanded, setIsPreferencesExpanded] = useState(false);

  function handleGenerate() {
    close();
    router.push(buildGenerateOutfitsHref(formality, additionalDetails, count));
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
    <Modal animationType="fade" transparent visible={isOpen} onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <Pressable
        onPress={close}
        style={{
          alignItems: 'center',
          backgroundColor: theme.colors.overlay,
          flex: 1,
          justifyContent: 'center',
          padding: spacing.lg,
        }}>
        <Pressable
          onPress={() => undefined}
          style={{
            backgroundColor: theme.colors.surface,
            borderRadius: radius.lg,
            maxHeight: screenHeight * 0.88,
            maxWidth: 440,
            overflow: 'hidden',
            width: '100%',
          }}>
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText variant="sectionTitle">Build from closet.</AppText>
              <Pressable hitSlop={8} onPress={close}>
                <AppIcon color={theme.colors.mutedText} name="close" size={22} />
              </Pressable>
            </View>

            {/* Formality — plain selection rows, a discreet checkmark on the selected value */}
            <View style={{ gap: spacing.xs }}>
              <AppText tone="muted" style={{ fontSize: 13 }}>Formality</AppText>
              <View>
                {LOOK_TIER_OPTIONS.map((tier, index) => {
                  const isSelected = formality === tier;
                  return (
                    <Pressable
                      key={tier}
                      onPress={() => setFormality(tier)}
                      style={({ pressed }) => [
                        {
                          alignItems: 'center',
                          borderTopColor: theme.colors.border,
                          borderTopWidth: index === 0 ? 0 : 1,
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          paddingVertical: spacing.sm + 2,
                        },
                        { backgroundColor: pressed ? theme.colors.subtleSurface : 'transparent' },
                      ]}>
                      <AppText>{formatTierLabel(tier)}</AppText>
                      {isSelected ? <AppIcon color={theme.colors.accent} name="check" size={18} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Number of looks */}
            <View style={{ gap: spacing.xs }}>
              <AppText tone="muted" style={{ fontSize: 13 }}>Number of looks</AppText>
              <SegmentedControl options={['1', '3', '5']} value={String(count)} onChange={(v) => setCount(Number(v) as 1 | 3 | 5)} />
            </View>

            {/* Preferences — collapsible, optional */}
            <View style={{ gap: spacing.md }}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: isPreferencesExpanded }}
                accessibilityLabel={isPreferencesExpanded ? 'Collapse preferences' : 'Expand preferences'}
                onPress={() => setIsPreferencesExpanded((v) => !v)}
                style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
                  <AppText tone="muted" style={{ fontSize: 13 }}>Preferences</AppText>
                  {additionalDetails.trim() && !isPreferencesExpanded ? (
                    <View style={{ backgroundColor: theme.colors.accent, borderRadius: radius.pill, height: 6, width: 6 }} />
                  ) : null}
                </View>
                <AppIcon color={theme.colors.subtleText} name={isPreferencesExpanded ? 'chevron-up' : 'chevron-down'} size={16} />
              </Pressable>
              {isPreferencesExpanded ? (
                <View style={{ gap: spacing.sm }}>
                  <AppText tone="muted" style={{ fontSize: 13, lineHeight: 19 }}>
                    e.g. include a sport coat, avoid suede, something for a client lunch.{' '}
                    <Text
                      accessibilityRole="link"
                      onPress={handleBuildAroundPiece}
                      style={{ color: theme.colors.accent, fontFamily: theme.fonts.sansMedium, fontWeight: '600', textDecorationLine: 'underline' }}>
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
                      fontFamily: theme.fonts.sans,
                      fontSize: 16,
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

            <PrimaryButton label={`Create ${count} look${count === 1 ? '' : 's'}`} onPress={handleGenerate} />
          </ScrollView>
        </Pressable>
      </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
