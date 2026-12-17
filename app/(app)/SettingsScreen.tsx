import { useState } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { PropertyRow } from '@/components/ui/property-row';
import { SelectionSheet, type SelectionSheetOption } from '@/components/ui/selection-sheet';
import { SensitivitySlider } from '@/components/ui/sensitivity-slider';
import { TextInput } from '@/components/ui/text-input';
import { radius, spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme, type AppearanceMode } from '@/contexts/theme-context';
import { BuildInfoSection } from '@/components/settings/BuildInfoSection';
import {
  useCarePreferences,
  upcomingDatesForWeekday,
  WEEKDAY_LABELS,
  RETURN_OFFSET_DAY_OPTIONS,
  formatReturnOffsetDays,
  RETURN_TIME_OPTIONS,
  formatReturnTime,
  buildCareScheduleSummary,
  formatNextPickupDate,
} from './useCarePreferences';
import { useClosetExport } from './useClosetExport';
import { useLogout } from './useLogout';
import { useSettings } from './useSettings';
import { BUILTIN_MODEL_DEFAULTS } from '@/lib/ai/model-config';

// ── Constants ──────────────────────────────────────────────────────────────────

const APPEARANCE_OPTIONS: { value: AppearanceMode; label: string; description: string }[] = [
  { value: 'light',  label: 'Light',  description: 'Always use light mode' },
  { value: 'dark',   label: 'Dark',   description: 'Always use dark mode' },
  { value: 'system', label: 'System', description: 'Follow device setting' },
];

// ── Screen ─────────────────────────────────────────────────────────────────────

export function SettingsScreen() {
  const { user } = useAuth();
  const { theme, appearanceMode, setAppearanceMode } = useTheme();
  const {
    sensitivity, setSensitivity, persistSensitivity, sensitivityLabel,
    trendiness, setTrendiness, persistTrendiness, trendinessLabel,
    fragranceVariety, setFragranceVariety, persistFragranceVariety, fragranceVarietyLabel,
    monthlyAiCost, appVersion,
    isRefreshingTrends, trendsRefreshMessage, refreshSeasonalTrends,
    isCheckingSupabaseDirect, supabaseDirectMessage, checkSupabaseDirectStatus, checkPayloadSize, cleanupLegacySketches,
    authEventLogMessage, viewAuthEventLog, resetAuthEventLog,
    hasOpenAiApiKey, openAiApiKeyDraft, setOpenAiApiKeyDraft, openAiApiKeyMessage, saveOpenAiApiKeyDraft, removeOpenAiApiKey,
    garmentModel, setGarmentModel, garmentQuality, setGarmentQuality,
    outfitModel, setOutfitModel, outfitQuality, setOutfitQuality,
    textModel, setTextModel, imageFallbacks, setImageFallbacks,
    modelConfigMessage, saveModelConfig, resetModelConfigToDefaults,
    isValidatingModels, modelValidationMessage, validateModels,
  } = useSettings();
  const { isExporting, exportMessage, exportCloset } = useClosetExport();
  const { handleLogout } = useLogout();
  const care = useCarePreferences();
  const [careSheet, setCareSheet] = useState<'weekday' | 'cadence' | 'anchor' | 'return-offset' | 'return-time' | null>(null);
  const careScheduleSummary = buildCareScheduleSummary({
    schedule: care.schedule,
    weekdayLabel: care.weekdayLabel,
    returnOffsetDays: care.returnOffsetDays,
    returnTime: care.returnTime,
  });

  const cardStyle = {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: spacing.md,
    padding: spacing.lg,
  } as const;

  return (
    <AppScreen scrollable avoidsKeyboard={false}>
      <View style={{ gap: spacing.xl }}>
        <AppText variant="pageTitle">Settings</AppText>

        {/* Appearance */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">Appearance</AppText>
            <AppText tone="muted">Choose how the app looks.</AppText>
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {APPEARANCE_OPTIONS.map((option) => {
              const isSelected = appearanceMode === option.value;
              return (
                <PressableScale
                  key={option.value}
                  onPress={() => void setAppearanceMode(option.value)}
                  accessibilityRole="button"
                  accessibilityLabel={`${option.label}: ${option.description}`}
                  accessibilityState={{ selected: isSelected }}
                  containerStyle={{ flex: 1 }}
                  style={{
                    alignItems: 'center',
                    backgroundColor: isSelected ? theme.colors.accent : theme.colors.subtleSurface,
                    borderColor: isSelected ? theme.colors.accent : theme.colors.border,
                    borderRadius: radius.sm,
                    borderWidth: 1,
                    gap: 4,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: spacing.md,
                  }}>
                  <AppText
                    variant="label"
                    style={{
                      color: isSelected ? theme.colors.inverseText : theme.colors.text,
                    }}>
                    {option.label}
                  </AppText>
                  <AppText
                    variant="metadata"
                    style={{
                      textAlign: 'center',
                      color: isSelected ? theme.colors.inverseText : theme.colors.subtleText,
                    }}>
                    {option.description}
                  </AppText>
                </PressableScale>
              );
            })}
          </View>
        </View>

        {/* Care — Project Rotation Package 5, Workstream E. Two rows,
            parallel to Appearance/Sensitivity above (ROTATION_INTERACTION_
            SPEC.md §12) — plus the actual anchor-date row and two
            preference toggles the fuller Package 5 authorization adds on
            top of that proposal. Every-other-Monday/Friday-evening are
            SUGGESTED defaults only (surfaced via the SelectionSheet
            options below); careServiceSchedule stays unset, and no
            fictional schedule exists, until the user has explicitly
            picked a real weekday AND a real anchor date. */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">Care</AppText>
            <AppText tone="muted">Configure your professional-care pickup schedule.</AppText>
          </View>

          <View>
            <PropertyRow label="Pickup day" value={care.weekdayLabel ?? 'Not set'} onPress={() => setCareSheet('weekday')} />
            <PropertyRow
              label="Cadence"
              value={care.schedule ? (care.schedule.cadence === 'fortnightly' ? 'Every other week' : 'Every week') : 'Not set'}
              onPress={() => (care.schedule ? setCareSheet('cadence') : undefined)}
            />
            <PropertyRow
              label="Start date"
              value={care.schedule?.anchorDate || 'Not set'}
              onPress={() => (care.schedule ? setCareSheet('anchor') : undefined)}
            />
            <PropertyRow label="Return window" value={formatReturnOffsetDays(care.returnOffsetDays)} onPress={() => setCareSheet('return-offset')} />
            <PropertyRow label="Return time" value={formatReturnTime(care.returnTime)} onPress={() => setCareSheet('return-time')} last />
          </View>

          {/* Project Swiss ER07: one combined, human-readable sentence
              instead of making the user mentally combine the five rows
              above — pure display/formatting, nothing configured here. */}
          {careScheduleSummary ? (
            <AppText variant="secondaryBody">{careScheduleSummary}</AppText>
          ) : null}

          {care.nextPickupDate ? (
            <AppText variant="metadata" tone="muted">Next pickup: {formatNextPickupDate(care.nextPickupDate)}</AppText>
          ) : null}

          <PressableScale
            scaleOnPress={false}
            accessibilityRole="button"
            accessibilityLabel={care.autoAssumeReturn ? 'Auto-assume return is on' : 'Auto-assume return is off'}
            onPress={() => void care.toggleAutoAssumeReturn(!care.autoAssumeReturn)}
            style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
            <AppIcon name={care.autoAssumeReturn ? 'check-circle' : 'circle'} size={18} color={care.autoAssumeReturn ? theme.colors.text : theme.colors.subtleText} />
            <AppText variant="label" style={{ flex: 1 }}>Assume returned if not confirmed by the expected date</AppText>
          </PressableScale>

          <PressableScale
            scaleOnPress={false}
            accessibilityRole="button"
            accessibilityLabel={care.dressShirtMandatoryPressing ? 'Mandatory pressing for dress shirts is on' : 'Mandatory pressing for dress shirts is off'}
            onPress={() => void care.toggleDressShirtMandatoryPressing(!care.dressShirtMandatoryPressing)}
            style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
            <AppIcon name={care.dressShirtMandatoryPressing ? 'check-circle' : 'circle'} size={18} color={care.dressShirtMandatoryPressing ? theme.colors.text : theme.colors.subtleText} />
            <AppText variant="label" style={{ flex: 1 }}>Require professional pressing for dress shirts</AppText>
          </PressableScale>
        </View>

        {/* Closet Match Sensitivity */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">Closet Match Sensitivity</AppText>
            <AppText tone="muted">
              Controls how strictly outfit suggestions match items in your closet. Category matching is always strict — this tunes color and shade tolerance.
            </AppText>
          </View>

          <SensitivitySlider
            value={sensitivity}
            onChange={setSensitivity}
            onChangeEnd={(v) => void persistSensitivity(v)}
            accessibilityLabel="Closet match sensitivity"
          />

          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText variant="metadata" tone="muted">Forgiving</AppText>
            <AppText variant="metadata" tone="muted">Precise</AppText>
          </View>

          <View
            style={{
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              padding: spacing.sm,
            }}>
            <AppText variant="label" tone="muted" style={{ textAlign: 'center' }}>
              {sensitivityLabel}
            </AppText>
          </View>
        </View>

        {/* Trendiness */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">Trendiness</AppText>
            <AppText tone="muted">
              Tunes how current vs. timeless your generated outfits feel. Lower leans into safe wardrobe classics; higher leans into current micro-trends and statement details.
            </AppText>
          </View>

          <SensitivitySlider
            value={trendiness}
            onChange={setTrendiness}
            onChangeEnd={(v) => void persistTrendiness(v)}
            accessibilityLabel="Outfit trendiness"
          />

          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText variant="metadata" tone="muted">Safe</AppText>
            <AppText variant="metadata" tone="muted">Trendy</AppText>
          </View>

          <View
            style={{
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              padding: spacing.sm,
            }}>
            <AppText variant="label" tone="muted" style={{ textAlign: 'center' }}>
              {trendinessLabel}
            </AppText>
          </View>
        </View>

        {/* Fragrance Variety */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">Fragrance Variety</AppText>
            <AppText tone="muted">
              Controls how outfit-matched fragrance picks are chosen from your closet. Best fit always picks the single closest match; variety rotates among any fragrance that's still a strong fit.
            </AppText>
          </View>

          <SensitivitySlider
            value={fragranceVariety}
            onChange={setFragranceVariety}
            onChangeEnd={(v) => void persistFragranceVariety(v)}
            accessibilityLabel="Fragrance variety"
          />

          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText variant="metadata" tone="muted">Best fit</AppText>
            <AppText variant="metadata" tone="muted">Variety</AppText>
          </View>

          <View
            style={{
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              padding: spacing.sm,
            }}>
            <AppText variant="label" tone="muted" style={{ textAlign: 'center' }}>
              {fragranceVarietyLabel}
            </AppText>
          </View>
        </View>

        {/* App version */}
        <View
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: radius.lg,
            borderWidth: 1,
            gap: spacing.sm,
            padding: spacing.lg,
          }}>
          <AppText variant="itemTitle">App version</AppText>
          <AppText tone="muted">Vesture {appVersion}</AppText>
          {/* Project Swiss ER01: tone="muted", not "subtle" — real account/
              cost information, not decoration (AA-contrast reasoning per
              DESIGN.md's Accessibility section). */}
          {user?.email ? (
            <AppText variant="metadata" tone="muted">Signed in as {user.email}</AppText>
          ) : null}
          {monthlyAiCost !== null ? (
            <AppText variant="metadata" tone="muted">AI usage this month: ${monthlyAiCost.toFixed(2)}</AppText>
          ) : null}
        </View>

        {/* Build Information (Project Swiss, Phase 02) */}
        <BuildInfoSection />

        {/* OpenAI API key (BYOK — local-first migration) */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">OpenAI API Key</AppText>
            <AppText tone="muted">
              Vesture's AI features (closet analysis, sketch generation, outfit matching) now call OpenAI directly from your device using your own API key, instead of going through a server. Stored on-device only, in the Keychain.
            </AppText>
            {/* Project Swiss ER01: tone="muted" — whether AI features will
                actually work is real information, not decoration. */}
            <AppText variant="metadata" tone="muted">
              {hasOpenAiApiKey ? 'A key is currently saved.' : 'No key saved yet — AI features will not work until one is added.'}
            </AppText>
          </View>
          <TextInput
            value={openAiApiKeyDraft}
            onChangeText={setOpenAiApiKeyDraft}
            placeholder="sk-..."
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <PrimaryButton
              label="Save Key"
              onPress={() => void saveOpenAiApiKeyDraft()}
              containerStyle={{ flex: 1 }}
            />
            {hasOpenAiApiKey ? (
              <PrimaryButton
                variant="danger"
                label="Remove"
                onPress={() => void removeOpenAiApiKey()}
              />
            ) : null}
          </View>
          {openAiApiKeyMessage ? (
            <AppText variant="metadata" tone="muted">{openAiApiKeyMessage}</AppText>
          ) : null}
        </View>

        {/* AI model configuration (BYOK — local-first migration) */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">AI Model Configuration</AppText>
            <AppText tone="muted">
              OpenAI's model catalog and your account's access to it can change over time. Every field below is optional — leave blank to use the app's built-in default (shown as a placeholder). Use "Validate Models" to check the currently configured models against your account before relying on them.
            </AppText>
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText variant="label">Garment / Accessory Sketch</AppText>
            <TextInput
              value={garmentModel}
              onChangeText={setGarmentModel}
              placeholder={BUILTIN_MODEL_DEFAULTS.garmentSketchModel}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TextInput
              value={garmentQuality}
              onChangeText={setGarmentQuality}
              placeholder={`quality: ${BUILTIN_MODEL_DEFAULTS.garmentSketchQuality} (low/medium/high/xhigh/max/auto)`}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText variant="label">Full Outfit Sketch</AppText>
            <TextInput
              value={outfitModel}
              onChangeText={setOutfitModel}
              placeholder={BUILTIN_MODEL_DEFAULTS.outfitSketchModel}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TextInput
              value={outfitQuality}
              onChangeText={setOutfitQuality}
              placeholder={`quality: ${BUILTIN_MODEL_DEFAULTS.outfitSketchQuality} (low/medium/high/xhigh/max/auto)`}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText variant="label">Text / Analysis Model</AppText>
            <TextInput
              value={textModel}
              onChangeText={setTextModel}
              placeholder={BUILTIN_MODEL_DEFAULTS.textModel}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText variant="label">Fallback Models (comma-separated, tried in order)</AppText>
            <TextInput
              value={imageFallbacks}
              onChangeText={setImageFallbacks}
              placeholder={BUILTIN_MODEL_DEFAULTS.imageModelFallbacks.join(', ')}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <PrimaryButton
              label="Save"
              onPress={() => void saveModelConfig()}
              containerStyle={{ flex: 1 }}
            />
            <PrimaryButton
              variant="secondary"
              label="Reset"
              onPress={() => void resetModelConfigToDefaults()}
            />
          </View>
          {modelConfigMessage ? (
            <AppText variant="metadata" tone="muted">{modelConfigMessage}</AppText>
          ) : null}

          <PrimaryButton
            variant="secondary"
            label={isValidatingModels ? 'Checking your account' : 'Validate Models'}
            loading={isValidatingModels}
            onPress={() => void validateModels()}
          />
          {modelValidationMessage ? (
            <AppText variant="metadata" tone="muted">{modelValidationMessage}</AppText>
          ) : null}
        </View>

        {/* Export closet */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">Export Your Closet</AppText>
            <AppText tone="muted">
              Download a ZIP with every garment and fragrance — full details plus sketches and original photos where available. Larger wardrobes can take up to a minute to prepare.
            </AppText>
          </View>
          <PrimaryButton
            variant="secondary"
            label={isExporting ? 'Preparing export' : 'Export Closet'}
            loading={isExporting}
            onPress={() => void exportCloset()}
          />
          {exportMessage ? (
            <AppText variant="metadata" tone="muted">{exportMessage}</AppText>
          ) : null}
        </View>

        {/* Debug — advanced tools */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">Debug</AppText>
            <AppText tone="muted">Advanced tools for troubleshooting.</AppText>
          </View>
          <PrimaryButton
            variant="secondary"
            label={isRefreshingTrends ? 'Requesting refresh' : 'Refresh Seasonal Fashion Trends'}
            loading={isRefreshingTrends}
            onPress={() => void refreshSeasonalTrends()}
          />
          {trendsRefreshMessage ? (
            <AppText variant="metadata" tone="muted">{trendsRefreshMessage}</AppText>
          ) : null}
          <PrimaryButton
            variant="secondary"
            label={isCheckingSupabaseDirect ? 'Checking' : 'Check Supabase Directly'}
            loading={isCheckingSupabaseDirect}
            onPress={() => void checkSupabaseDirectStatus()}
          />
          {supabaseDirectMessage ? (
            <AppText variant="metadata" tone="muted">{supabaseDirectMessage}</AppText>
          ) : null}
          <PrimaryButton
            variant="secondary"
            label={isCheckingSupabaseDirect ? 'Checking' : 'Check Saved-Outfits Payload Size'}
            loading={isCheckingSupabaseDirect}
            onPress={() => void checkPayloadSize()}
          />
          <PrimaryButton
            variant="secondary"
            label={isCheckingSupabaseDirect ? 'Working' : 'Clean Up Legacy Sketch Data'}
            loading={isCheckingSupabaseDirect}
            onPress={() => void cleanupLegacySketches()}
          />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <PrimaryButton
              variant="secondary"
              label="View Auth Event Log"
              onPress={() => void viewAuthEventLog()}
              containerStyle={{ flex: 1 }}
            />
            <PrimaryButton
              variant="secondary"
              label="Clear"
              onPress={() => void resetAuthEventLog()}
            />
          </View>
          {authEventLogMessage ? (
            <AppText variant="metadata" tone="muted">{authEventLogMessage}</AppText>
          ) : null}
        </View>

        {/* Sign out */}
        <PrimaryButton label="Sign out" onPress={handleLogout} variant="danger" />

      </View>

      {careSheet === 'weekday' ? (
        <SelectionSheet
          title="Pickup day"
          options={WEEKDAY_LABELS.map((label, value) => ({ value: String(value), label }))}
          value={care.schedule ? String(care.schedule.pickupWeekday) : undefined}
          onSelect={(value) => {
            if (value !== undefined) void care.setPickupWeekday(Number(value));
            setCareSheet(null);
          }}
          onClose={() => setCareSheet(null)}
        />
      ) : null}

      {careSheet === 'cadence' && care.schedule ? (
        <SelectionSheet
          title="Cadence"
          options={[{ value: 'weekly', label: 'Every week' }, { value: 'fortnightly', label: 'Every other week' }] as SelectionSheetOption<'weekly' | 'fortnightly'>[]}
          value={care.schedule.cadence}
          onSelect={(value) => {
            if (value) void care.setCadence(value);
            setCareSheet(null);
          }}
          onClose={() => setCareSheet(null)}
        />
      ) : null}

      {careSheet === 'anchor' && care.schedule ? (
        <SelectionSheet
          title="Start date"
          options={upcomingDatesForWeekday(care.schedule.pickupWeekday).map((date) => ({ value: date, label: date }))}
          value={care.schedule.anchorDate || undefined}
          onSelect={(value) => {
            if (value && care.schedule) void care.setAnchorDate(value, care.schedule.pickupWeekday, care.schedule.cadence);
            setCareSheet(null);
          }}
          onClose={() => setCareSheet(null)}
        />
      ) : null}

      {careSheet === 'return-offset' ? (
        <SelectionSheet
          title="Return window"
          options={RETURN_OFFSET_DAY_OPTIONS.map((days) => ({ value: String(days), label: formatReturnOffsetDays(days) }))}
          value={String(care.returnOffsetDays)}
          onSelect={(value) => {
            if (value) void care.setReturnOffsetDays(Number(value));
            setCareSheet(null);
          }}
          onClose={() => setCareSheet(null)}
        />
      ) : null}

      {careSheet === 'return-time' ? (
        <SelectionSheet
          title="Return time"
          options={RETURN_TIME_OPTIONS.map((time) => ({ value: time, label: formatReturnTime(time) }))}
          value={care.returnTime}
          onSelect={(value) => {
            if (value) void care.setReturnTime(value);
            setCareSheet(null);
          }}
          onClose={() => setCareSheet(null)}
        />
      ) : null}
    </AppScreen>
  );
}
