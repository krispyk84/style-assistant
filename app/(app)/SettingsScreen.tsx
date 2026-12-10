import { View } from 'react-native';

import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { SensitivitySlider } from '@/components/ui/sensitivity-slider';
import { TextInput } from '@/components/ui/text-input';
import { radius, spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme, type AppearanceMode } from '@/contexts/theme-context';
import { useClosetExport } from './useClosetExport';
import { BuildInfoSection } from './BuildInfoSection';
import { useLogout } from './useLogout';
import { useSettings } from './useSettings';
import { useMigrateCloset } from './useMigrateCloset';
import { useMigrateFavouritesAndWeekPlan } from './useMigrateFavouritesAndWeekPlan';
import { useMigrateProfile } from './useMigrateProfile';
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
    isCheckingCloudBackup, cloudBackupMessage, checkCloudBackupStatus,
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
  const { isMigrating, migrationMessage, migrateClosetFromCloud } = useMigrateCloset();
  const { isMigrating: isMigratingFavourites, migrationMessage: favouritesMigrationMessage, migrateFavouritesAndWeekPlanFromCloud } = useMigrateFavouritesAndWeekPlan();
  const { isMigrating: isMigratingProfile, migrationMessage: profileMigrationMessage, migrateProfileFromCloud } = useMigrateProfile();
  const { handleLogout } = useLogout();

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
          {user?.email ? (
            <AppText variant="metadata" tone="subtle">Signed in as {user.email}</AppText>
          ) : null}
          {monthlyAiCost !== null ? (
            <AppText variant="metadata" tone="subtle">AI usage this month: ${monthlyAiCost.toFixed(2)}</AppText>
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
            <AppText variant="metadata" tone="subtle">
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

        {/* Import closet from cloud (local-first migration, Phase 4) */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">Import Closet from Cloud</AppText>
            <AppText tone="muted">
              One-time migration: pulls your existing closet items and their photos/sketches from the cloud backend into this device's local storage. Safe to run more than once — anything already imported is left untouched, never re-downloaded or duplicated.
            </AppText>
          </View>
          <PrimaryButton
            variant="secondary"
            label={isMigrating ? 'Importing' : 'Import Closet from Cloud'}
            loading={isMigrating}
            onPress={() => void migrateClosetFromCloud()}
          />
          {migrationMessage ? (
            <AppText variant="metadata" tone="muted">{migrationMessage}</AppText>
          ) : null}
        </View>

        {/* Import favourites + week plan from cloud (local-first migration) */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">Import Favourites & Week Plan from Cloud</AppText>
            <AppText tone="muted">
              One-time migration: pulls your existing favourited outfits and week plan — both from Create a Look and Generate 5 Outfits — into this device's local storage. Safe to run more than once — anything already imported is left untouched.
            </AppText>
          </View>
          <PrimaryButton
            variant="secondary"
            label={isMigratingFavourites ? 'Importing' : 'Import Favourites & Week Plan from Cloud'}
            loading={isMigratingFavourites}
            onPress={() => void migrateFavouritesAndWeekPlanFromCloud()}
          />
          {favouritesMigrationMessage ? (
            <AppText variant="metadata" tone="muted">{favouritesMigrationMessage}</AppText>
          ) : null}
        </View>

        {/* Import profile from cloud (local-first migration) */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="itemTitle">Import Profile from Cloud</AppText>
            <AppText tone="muted">
              One-time migration: pulls your existing profile from the cloud backend into this device's local storage. Safe to run more than once — if this device already has a profile, nothing is overwritten.
            </AppText>
          </View>
          <PrimaryButton
            variant="secondary"
            label={isMigratingProfile ? 'Importing' : 'Import Profile from Cloud'}
            loading={isMigratingProfile}
            onPress={() => void migrateProfileFromCloud()}
          />
          {profileMigrationMessage ? (
            <AppText variant="metadata" tone="muted">{profileMigrationMessage}</AppText>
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
            label={isCheckingCloudBackup ? 'Checking' : 'Check Cloud Backup Status'}
            loading={isCheckingCloudBackup}
            onPress={() => void checkCloudBackupStatus()}
          />
          {cloudBackupMessage ? (
            <AppText variant="metadata" tone="muted">{cloudBackupMessage}</AppText>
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
    </AppScreen>
  );
}
