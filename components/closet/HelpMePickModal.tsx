import { Image } from 'expo-image';

import { AppIcon } from '@/components/ui/app-icon';
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { fontFamilies, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { STYLISTS, type StylistId } from '@/lib/stylists';
import { closetService } from '@/services/closet';
import type { useHelpMePick } from './useHelpMePick';

// ── Option constants ───────────────────────────────────────────────────────────

const DAY_TYPE_OPTIONS = [
  { value: 'casual', label: 'Casual day' },
  { value: 'work', label: 'Work' },
  { value: 'weekend', label: 'Weekend' },
  { value: 'date', label: 'Date' },
  { value: 'formal', label: 'Formal event' },
] as const;

const VIBE_OPTIONS = [
  { value: 'classic', label: 'Classic' },
  { value: 'refined', label: 'Refined' },
  { value: 'relaxed', label: 'Relaxed' },
  { value: 'bold', label: 'Bold' },
  { value: 'minimal', label: 'Minimal' },
] as const;

const RISK_OPTIONS = [
  { value: 'safe', label: 'Play it safe' },
  { value: 'balanced', label: 'Mix it up' },
  { value: 'adventurous', label: 'Surprise me' },
] as const;

const SEASON_OPTIONS = [
  { value: '', label: 'No preference' },
  { value: 'spring', label: 'Spring' },
  { value: 'summer', label: 'Summer' },
  { value: 'fall', label: 'Fall' },
  { value: 'winter', label: 'Winter' },
] as const;

// ── Types ─────────────────────────────────────────────────────────────────────

type HelpMePickModalProps = {
  hook: ReturnType<typeof useHelpMePick>;
  onUseItem: (params: { closetItemId: string; closetItemTitle: string; closetItemImageUrl: string; closetItemFitStatus?: string }) => void;
  /**
   * When true, the result card's "Use this piece" hands the item to
   * `onUseItem` and closes — it does NOT record the anchor itself and does
   * NOT push to /create-look, because the caller is already inside
   * Style a piece: the caller's own `handleClosetItemSelected` records the
   * anchor (via `incrementClosetItemAnchorCount`), and pushing would
   * re-open the same screen. Default false preserves the old
   * standalone-from-Closet behaviour.
   */
  stayOnCurrentScreen?: boolean;
};

// ── Component ─────────────────────────────────────────────────────────────────

export function HelpMePickModal({ hook, onUseItem, stayOnCurrentScreen = false }: HelpMePickModalProps) {
  const { theme } = useTheme();

  const {
    isOpen, modalState, error,
    result, stylistId, setStylistId,
    dayType, setDayType, vibe, setVibe, risk, setRisk,
    season, setSeason,
    handlePick, handlePickAgain,
  } = hook;

  const selectedStylist = STYLISTS.find((s) => s.id === stylistId) ?? STYLISTS[0]!;

  // Custom animated sheet -> canonical BottomSheetModal (the StylistChooserModal
  // conversion, 05B): the sheet owns motion, drag-to-dismiss, safe-area
  // insets and backdrop. The parent mounts this unconditionally, so
  // visible=false plays the exit animation and hook.close() only flips
  // isOpen.
  return (
    <BottomSheetModal
      visible={isOpen}
      onClose={hook.close}
      maxHeight="90%"
      accessibilityLabel="Help me choose">
      <ScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg, paddingTop: spacing.md }}>

        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ gap: 2 }}>
            {/* Named for what it is (Package 03, #45 / O-9): a stylist
                chooses ONE starting piece from the closet. It generates no
                looks — that is Ask a stylist — so its wording never says
                "looks" and its action is "Ask … to choose". */}
            <AppText variant="sectionHeading">Help me choose.</AppText>
            <AppText tone="muted" variant="secondaryBody">A stylist picks one starting piece from your closet.</AppText>
          </View>
          <PressableScale accessibilityLabel="Close" accessibilityRole="button" hitSlop={11} onPress={hook.close}>
            <AppIcon color={theme.colors.mutedText} name="close" size={22} />
          </PressableScale>
        </View>

        {/* Content */}
        {modalState === 'loading' ? (
          <View style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl }}>
            <VestureOrbit size="large" accessibilityLabel="Choosing a piece" />
            <AppText tone="muted" style={{ textAlign: 'center' }}>
              {selectedStylist.name} is choosing a piece.
            </AppText>
          </View>
        ) : modalState === 'result' && result ? (
          <ResultCard
            result={result}
            onUseItem={onUseItem}
            onPickAgain={handlePickAgain}
            onClose={hook.close}
            stayOnCurrentScreen={stayOnCurrentScreen}
          />
        ) : (
          <IntentForm
            stylistId={stylistId}
            onStylistChange={(id) => setStylistId(id)}
            dayType={dayType}
            onDayTypeChange={setDayType}
            vibe={vibe}
            onVibeChange={setVibe}
            risk={risk}
            onRiskChange={setRisk}
            season={season}
            onSeasonChange={setSeason}
            error={error}
            onPick={() => void handlePick()}
          />
        )}
      </ScrollView>
    </BottomSheetModal>
  );
}

// ── Intent form ───────────────────────────────────────────────────────────────

type IntentFormProps = {
  stylistId: StylistId;
  onStylistChange: (id: StylistId) => void;
  dayType: string;
  onDayTypeChange: (v: string) => void;
  vibe: string;
  onVibeChange: (v: string) => void;
  risk: string;
  onRiskChange: (v: string) => void;
  season: string;
  onSeasonChange: (v: string) => void;
  error: string | null;
  onPick: () => void;
};

function IntentForm({
  stylistId, onStylistChange,
  dayType, onDayTypeChange,
  vibe, onVibeChange,
  risk, onRiskChange,
  season, onSeasonChange,
  error, onPick,
}: IntentFormProps) {
  const { theme } = useTheme();
  return (
    <>
      {/* Stylist selector */}
      <View style={{ gap: spacing.sm }}>
        <AppText variant="eyebrow" tone="muted">
          Your stylist
        </AppText>
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          {STYLISTS.map((stylist) => {
            const isSelected = stylistId === stylist.id;
            return (
              <PressableScale
                key={stylist.id}
                accessibilityLabel={stylist.name}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => onStylistChange(stylist.id)}
                containerStyle={{ flex: 1 }}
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
                <View
                  style={{
                    borderColor: isSelected ? theme.colors.accent : theme.colors.border,
                    borderRadius: radius.pill,
                    borderWidth: 2,
                    height: 72,
                    overflow: 'hidden',
                    width: 72,
                  }}>
                  <Image
                    contentFit="cover"
                    contentPosition="top"
                    source={stylist.image}
                    style={{ height: '100%', width: '100%' }}
                  />
                </View>
                <AppText variant="label" style={{ textAlign: 'center' }}>{stylist.name}</AppText>
                {isSelected ? (
                  <AppIcon color={theme.colors.accent} name="check-circle" size={16} />
                ) : (
                  <AppIcon color={theme.colors.border} name="circle" size={16} />
                )}
              </PressableScale>
            );
          })}
        </View>
      </View>

      {/* Day type */}
      <OptionRow
        label="What's the day like?"
        options={DAY_TYPE_OPTIONS as unknown as readonly { value: string; label: string }[]}
        value={dayType}
        onChange={onDayTypeChange}
      />

      {/* Vibe */}
      <OptionRow
        label="What vibe?"
        options={VIBE_OPTIONS as unknown as readonly { value: string; label: string }[]}
        value={vibe}
        onChange={onVibeChange}
      />

      {/* Risk */}
      <OptionRow
        label="Style risk?"
        options={RISK_OPTIONS as unknown as readonly { value: string; label: string }[]}
        value={risk}
        onChange={onRiskChange}
      />

      {/* Season */}
      <OptionRow
        label="Season?"
        options={SEASON_OPTIONS as unknown as readonly { value: string; label: string }[]}
        value={season}
        onChange={onSeasonChange}
      />

      {error ? (
        <AppText variant="secondaryBody" style={{ color: theme.colors.danger, textAlign: 'center' }}>{error}</AppText>
      ) : null}

      <PrimaryButton label={`Ask ${STYLISTS.find((s) => s.id === stylistId)?.name ?? 'a stylist'} to choose`} onPress={onPick} />
    </>
  );
}

// ── Option row ─────────────────────────────────────────────────────────────────

type OptionRowProps = {
  label: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
};

function OptionRow({ label, options, value, onChange }: OptionRowProps) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="eyebrow" tone="muted">
        {label}
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <PressableScale
              key={opt.value}
              accessibilityLabel={opt.label}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onChange(opt.value)}
              style={{
                borderRadius: radius.pill,
                borderWidth: 1,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.xs,
                backgroundColor: active ? theme.colors.accent : theme.colors.surface,
                borderColor: active ? theme.colors.accent : theme.colors.border,
              }}>
              <AppText variant="label" style={{ color: active ? theme.colors.inverseText : theme.colors.text }}>
                {opt.label}
              </AppText>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

// ── Result card ────────────────────────────────────────────────────────────────

type ResultCardProps = {
  result: NonNullable<ReturnType<typeof useHelpMePick>['result']>;
  onUseItem: HelpMePickModalProps['onUseItem'];
  onPickAgain: () => void;
  onClose: () => void;
  stayOnCurrentScreen: boolean;
};

function ResultCard({ result, onUseItem, onPickAgain, onClose, stayOnCurrentScreen }: ResultCardProps) {
  const { theme } = useTheme();
  const router = useRouter();
  const stylist = STYLISTS.find((s) => s.id === result.stylistId) ?? STYLISTS[0]!;

  function handleUseItem() {
    onClose();
    onUseItem({
      closetItemId: result.itemId,
      closetItemTitle: result.itemTitle,
      closetItemImageUrl: result.itemImageUrl ?? '',
      closetItemFitStatus: result.itemFitStatus ?? undefined,
    });
    if (stayOnCurrentScreen) return;
    // Standalone use (not inside Style a piece): record the anchor here —
    // the caller inside Style a piece records it via its own
    // `handleClosetItemSelected`, so recording here too would double-count
    // `timesAnchored` — and navigate to the form with the picked piece.
    void closetService.recordAnchorUsed(result.itemId);
    router.push({
      pathname: '/create-look',
      params: {
        closetItemId: result.itemId,
        closetItemTitle: result.itemTitle,
        closetItemImageUrl: result.itemImageUrl ?? '',
        closetItemFitStatus: result.itemFitStatus ?? '',
      },
    });
  }

  return (
    <View style={{ gap: spacing.lg }}>
      {/* Stylist attribution */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View
          style={{
            borderColor: theme.colors.border,
            borderRadius: radius.pill,
            borderWidth: 1,
            height: 40,
            overflow: 'hidden',
            width: 40,
          }}>
          <Image
            contentFit="cover"
            contentPosition="top"
            source={stylist.image}
            style={{ height: '100%', width: '100%' }}
          />
        </View>
        <View style={{ gap: 1 }}>
          <AppText variant="label">{stylist.name}</AppText>
          <AppText tone="muted" variant="caption">recommends</AppText>
        </View>
      </View>

      {/* Item card */}
      <View
        style={{
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
          borderRadius: radius.lg,
          borderWidth: 1,
          overflow: 'hidden',
        }}>
        {result.itemImageUrl ? (
          <View style={{ backgroundColor: theme.colors.card, height: 320 }}>
            <Image
              contentFit="contain"
              source={{ uri: result.itemImageUrl }}
              style={{ height: '100%', width: '100%' }}
            />
          </View>
        ) : (
          <View
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.surface,
              height: 120,
              justifyContent: 'center',
            }}>
            <AppIcon color={theme.colors.subtleText} name="shirt" size={36} />
          </View>
        )}
        <View style={{ gap: spacing.xs, padding: spacing.md }}>
          <AppText variant="sectionHeading">{result.itemTitle}</AppText>
          <AppText tone="muted" variant="secondaryBody" style={{ fontFamily: fontFamilies.italic }}>&ldquo;{result.reason}&rdquo;</AppText>
        </View>
      </View>

      {/* Actions */}
      <PrimaryButton label="Use this piece" onPress={handleUseItem} />
      <PrimaryButton label="Choose another" onPress={onPickAgain} variant="secondary" />
    </View>
  );
}
