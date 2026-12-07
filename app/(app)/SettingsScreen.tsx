import { Pressable, TextInput, View } from 'react-native';

import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { SensitivitySlider } from '@/components/ui/sensitivity-slider';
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

  const fieldInputStyle = {
    backgroundColor: theme.colors.card,
    borderColor: theme.colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: theme.colors.text,
    fontSize: 14,
    padding: spacing.sm,
  } as const;

  return (
    <AppScreen scrollable avoidsKeyboard={false}>
      <View style={{ gap: spacing.xl }}>
        <AppText variant="heroSmall">Settings</AppText>

        {/* Appearance */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">Appearance</AppText>
            <AppText tone="muted">Choose how the app looks.</AppText>
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {APPEARANCE_OPTIONS.map((option) => {
              const isSelected = appearanceMode === option.value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => void setAppearanceMode(option.value)}
                  style={{
                    flex: 1,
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
                    style={{
                      fontFamily: theme.fonts.sansMedium, fontWeight: '600',
                      fontSize: 13,
                      color: isSelected ? theme.colors.inverseText : theme.colors.text,
                    }}>
                    {option.label}
                  </AppText>
                  <AppText
                    style={{
                      fontSize: 10,
                      textAlign: 'center',
                      color: isSelected ? theme.colors.inverseText : theme.colors.subtleText,
                    }}>
                    {option.description}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Closet Match Sensitivity */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">Closet Match Sensitivity</AppText>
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
            <AppText tone="muted" style={{ fontSize: 12 }}>Forgiving</AppText>
            <AppText tone="muted" style={{ fontSize: 12 }}>Precise</AppText>
          </View>

          <View
            style={{
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              padding: spacing.sm,
            }}>
            <AppText tone="muted" style={{ fontSize: 13, textAlign: 'center' }}>
              {sensitivityLabel}
            </AppText>
          </View>
        </View>

        {/* Trendiness */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">Trendiness</AppText>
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
            <AppText tone="muted" style={{ fontSize: 12 }}>Safe</AppText>
            <AppText tone="muted" style={{ fontSize: 12 }}>Trendy</AppText>
          </View>

          <View
            style={{
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              padding: spacing.sm,
            }}>
            <AppText tone="muted" style={{ fontSize: 13, textAlign: 'center' }}>
              {trendinessLabel}
            </AppText>
          </View>
        </View>

        {/* Fragrance Variety */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">Fragrance Variety</AppText>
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
            <AppText tone="muted" style={{ fontSize: 12 }}>Best fit</AppText>
            <AppText tone="muted" style={{ fontSize: 12 }}>Variety</AppText>
          </View>

          <View
            style={{
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              padding: spacing.sm,
            }}>
            <AppText tone="muted" style={{ fontSize: 13, textAlign: 'center' }}>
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
          <AppText variant="sectionTitle">App version</AppText>
          <AppText tone="muted">Vesture {appVersion}</AppText>
          {user?.email ? (
            <AppText tone="subtle" style={{ fontSize: 12 }}>Signed in as {user.email}</AppText>
          ) : null}
          {monthlyAiCost !== null ? (
            <AppText tone="subtle" style={{ fontSize: 12 }}>AI usage this month: ${monthlyAiCost.toFixed(2)}</AppText>
          ) : null}
        </View>

        {/* Build Information (Project Swiss, Phase 02) */}
        <BuildInfoSection />

        {/* OpenAI API key (BYOK — local-first migration) */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">OpenAI API Key</AppText>
            <AppText tone="muted">
              Vesture's AI features (closet analysis, sketch generation, outfit matching) now call OpenAI directly from your device using your own API key, instead of going through a server. Stored on-device only, in the Keychain.
            </AppText>
            <AppText tone="subtle" style={{ fontSize: 12 }}>
              {hasOpenAiApiKey ? 'A key is currently saved.' : 'No key saved yet — AI features will not work until one is added.'}
            </AppText>
          </View>
          <TextInput
            value={openAiApiKeyDraft}
            onChangeText={setOpenAiApiKeyDraft}
            placeholder="sk-..."
            placeholderTextColor={theme.colors.subtleText}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            style={{
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              color: theme.colors.text,
              fontSize: 14,
              padding: spacing.sm,
            }}
          />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Pressable
              onPress={() => void saveOpenAiApiKeyDraft()}
              style={{
                alignItems: 'center',
                backgroundColor: theme.colors.accent,
                borderRadius: radius.sm,
                flex: 1,
                justifyContent: 'center',
                minHeight: 48,
                paddingHorizontal: spacing.md,
              }}>
              <AppText style={{ color: theme.colors.inverseText, fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>Save Key</AppText>
            </Pressable>
            {hasOpenAiApiKey ? (
              <Pressable
                onPress={() => void removeOpenAiApiKey()}
                style={{
                  alignItems: 'center',
                  backgroundColor: theme.colors.subtleSurface,
                  borderColor: theme.colors.border,
                  borderRadius: radius.sm,
                  borderWidth: 1,
                  justifyContent: 'center',
                  minHeight: 48,
                  paddingHorizontal: spacing.md,
                }}>
                <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>Remove</AppText>
              </Pressable>
            ) : null}
          </View>
          {openAiApiKeyMessage ? (
            <AppText tone="muted" style={{ fontSize: 12 }}>{openAiApiKeyMessage}</AppText>
          ) : null}
        </View>

        {/* AI model configuration (BYOK — local-first migration) */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">AI Model Configuration</AppText>
            <AppText tone="muted">
              OpenAI's model catalog and your account's access to it can change over time. Every field below is optional — leave blank to use the app's built-in default (shown as a placeholder). Use "Validate Models" to check the currently configured models against your account before relying on them.
            </AppText>
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>Garment / Accessory Sketch</AppText>
            <TextInput
              value={garmentModel}
              onChangeText={setGarmentModel}
              placeholder={BUILTIN_MODEL_DEFAULTS.garmentSketchModel}
              placeholderTextColor={theme.colors.subtleText}
              autoCapitalize="none"
              autoCorrect={false}
              style={fieldInputStyle}
            />
            <TextInput
              value={garmentQuality}
              onChangeText={setGarmentQuality}
              placeholder={`quality: ${BUILTIN_MODEL_DEFAULTS.garmentSketchQuality} (low/medium/high/xhigh/max/auto)`}
              placeholderTextColor={theme.colors.subtleText}
              autoCapitalize="none"
              autoCorrect={false}
              style={fieldInputStyle}
            />
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>Full Outfit Sketch</AppText>
            <TextInput
              value={outfitModel}
              onChangeText={setOutfitModel}
              placeholder={BUILTIN_MODEL_DEFAULTS.outfitSketchModel}
              placeholderTextColor={theme.colors.subtleText}
              autoCapitalize="none"
              autoCorrect={false}
              style={fieldInputStyle}
            />
            <TextInput
              value={outfitQuality}
              onChangeText={setOutfitQuality}
              placeholder={`quality: ${BUILTIN_MODEL_DEFAULTS.outfitSketchQuality} (low/medium/high/xhigh/max/auto)`}
              placeholderTextColor={theme.colors.subtleText}
              autoCapitalize="none"
              autoCorrect={false}
              style={fieldInputStyle}
            />
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>Text / Analysis Model</AppText>
            <TextInput
              value={textModel}
              onChangeText={setTextModel}
              placeholder={BUILTIN_MODEL_DEFAULTS.textModel}
              placeholderTextColor={theme.colors.subtleText}
              autoCapitalize="none"
              autoCorrect={false}
              style={fieldInputStyle}
            />
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>Fallback Models (comma-separated, tried in order)</AppText>
            <TextInput
              value={imageFallbacks}
              onChangeText={setImageFallbacks}
              placeholder={BUILTIN_MODEL_DEFAULTS.imageModelFallbacks.join(', ')}
              placeholderTextColor={theme.colors.subtleText}
              autoCapitalize="none"
              autoCorrect={false}
              style={fieldInputStyle}
            />
          </View>

          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Pressable
              onPress={() => void saveModelConfig()}
              style={{
                alignItems: 'center',
                backgroundColor: theme.colors.accent,
                borderRadius: radius.sm,
                flex: 1,
                justifyContent: 'center',
                minHeight: 48,
                paddingHorizontal: spacing.md,
              }}>
              <AppText style={{ color: theme.colors.inverseText, fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>Save</AppText>
            </Pressable>
            <Pressable
              onPress={() => void resetModelConfigToDefaults()}
              style={{
                alignItems: 'center',
                backgroundColor: theme.colors.subtleSurface,
                borderColor: theme.colors.border,
                borderRadius: radius.sm,
                borderWidth: 1,
                justifyContent: 'center',
                minHeight: 48,
                paddingHorizontal: spacing.md,
              }}>
              <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>Reset</AppText>
            </Pressable>
          </View>
          {modelConfigMessage ? (
            <AppText tone="muted" style={{ fontSize: 12 }}>{modelConfigMessage}</AppText>
          ) : null}

          <Pressable
            disabled={isValidatingModels}
            onPress={() => void validateModels()}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              justifyContent: 'center',
              minHeight: 48,
              opacity: isValidatingModels ? 0.6 : 1,
              paddingHorizontal: spacing.md,
            }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>
              {isValidatingModels ? 'Checking your account…' : 'Validate Models'}
            </AppText>
          </Pressable>
          {modelValidationMessage ? (
            <AppText tone="muted" style={{ fontSize: 12 }}>{modelValidationMessage}</AppText>
          ) : null}
        </View>

        {/* Import closet from cloud (local-first migration, Phase 4) */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">Import Closet from Cloud</AppText>
            <AppText tone="muted">
              One-time migration: pulls your existing closet items and their photos/sketches from the cloud backend into this device's local storage. Safe to run more than once — anything already imported is left untouched, never re-downloaded or duplicated.
            </AppText>
          </View>
          <Pressable
            disabled={isMigrating}
            onPress={() => void migrateClosetFromCloud()}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              justifyContent: 'center',
              minHeight: 48,
              opacity: isMigrating ? 0.6 : 1,
              paddingHorizontal: spacing.md,
            }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>
              {isMigrating ? 'Importing…' : 'Import Closet from Cloud'}
            </AppText>
          </Pressable>
          {migrationMessage ? (
            <AppText tone="muted" style={{ fontSize: 12 }}>{migrationMessage}</AppText>
          ) : null}
        </View>

        {/* Import favourites + week plan from cloud (local-first migration) */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">Import Favourites & Week Plan from Cloud</AppText>
            <AppText tone="muted">
              One-time migration: pulls your existing favourited outfits and week plan — both from Create a Look and Generate 5 Outfits — into this device's local storage. Safe to run more than once — anything already imported is left untouched.
            </AppText>
          </View>
          <Pressable
            disabled={isMigratingFavourites}
            onPress={() => void migrateFavouritesAndWeekPlanFromCloud()}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              justifyContent: 'center',
              minHeight: 48,
              opacity: isMigratingFavourites ? 0.6 : 1,
              paddingHorizontal: spacing.md,
            }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>
              {isMigratingFavourites ? 'Importing…' : 'Import Favourites & Week Plan from Cloud'}
            </AppText>
          </Pressable>
          {favouritesMigrationMessage ? (
            <AppText tone="muted" style={{ fontSize: 12 }}>{favouritesMigrationMessage}</AppText>
          ) : null}
        </View>

        {/* Import profile from cloud (local-first migration) */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">Import Profile from Cloud</AppText>
            <AppText tone="muted">
              One-time migration: pulls your existing profile from the cloud backend into this device's local storage. Safe to run more than once — if this device already has a profile, nothing is overwritten.
            </AppText>
          </View>
          <Pressable
            disabled={isMigratingProfile}
            onPress={() => void migrateProfileFromCloud()}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              justifyContent: 'center',
              minHeight: 48,
              opacity: isMigratingProfile ? 0.6 : 1,
              paddingHorizontal: spacing.md,
            }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>
              {isMigratingProfile ? 'Importing…' : 'Import Profile from Cloud'}
            </AppText>
          </Pressable>
          {profileMigrationMessage ? (
            <AppText tone="muted" style={{ fontSize: 12 }}>{profileMigrationMessage}</AppText>
          ) : null}
        </View>

        {/* Export closet */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">Export Your Closet</AppText>
            <AppText tone="muted">
              Download a ZIP with every garment and fragrance — full details plus sketches and original photos where available. Larger wardrobes can take up to a minute to prepare.
            </AppText>
          </View>
          <Pressable
            disabled={isExporting}
            onPress={() => void exportCloset()}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              justifyContent: 'center',
              minHeight: 48,
              opacity: isExporting ? 0.6 : 1,
              paddingHorizontal: spacing.md,
            }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>
              {isExporting ? 'Preparing export…' : 'Export Closet'}
            </AppText>
          </Pressable>
          {exportMessage ? (
            <AppText tone="muted" style={{ fontSize: 12 }}>{exportMessage}</AppText>
          ) : null}
        </View>

        {/* Debug — advanced tools */}
        <View style={cardStyle}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="sectionTitle">Debug</AppText>
            <AppText tone="muted">Advanced tools for troubleshooting.</AppText>
          </View>
          <Pressable
            disabled={isRefreshingTrends}
            onPress={() => void refreshSeasonalTrends()}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              justifyContent: 'center',
              minHeight: 48,
              opacity: isRefreshingTrends ? 0.6 : 1,
              paddingHorizontal: spacing.md,
            }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>
              {isRefreshingTrends ? 'Requesting refresh…' : 'Refresh Seasonal Fashion Trends'}
            </AppText>
          </Pressable>
          {trendsRefreshMessage ? (
            <AppText tone="muted" style={{ fontSize: 12 }}>{trendsRefreshMessage}</AppText>
          ) : null}
          <Pressable
            disabled={isCheckingCloudBackup}
            onPress={() => void checkCloudBackupStatus()}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              justifyContent: 'center',
              minHeight: 48,
              opacity: isCheckingCloudBackup ? 0.6 : 1,
              paddingHorizontal: spacing.md,
            }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>
              {isCheckingCloudBackup ? 'Checking…' : 'Check Cloud Backup Status'}
            </AppText>
          </Pressable>
          {cloudBackupMessage ? (
            <AppText tone="muted" style={{ fontSize: 12 }}>{cloudBackupMessage}</AppText>
          ) : null}
          <Pressable
            disabled={isCheckingSupabaseDirect}
            onPress={() => void checkSupabaseDirectStatus()}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              justifyContent: 'center',
              minHeight: 48,
              opacity: isCheckingSupabaseDirect ? 0.6 : 1,
              paddingHorizontal: spacing.md,
            }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>
              {isCheckingSupabaseDirect ? 'Checking…' : 'Check Supabase Directly'}
            </AppText>
          </Pressable>
          {supabaseDirectMessage ? (
            <AppText tone="muted" style={{ fontSize: 12 }}>{supabaseDirectMessage}</AppText>
          ) : null}
          <Pressable
            disabled={isCheckingSupabaseDirect}
            onPress={() => void checkPayloadSize()}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              justifyContent: 'center',
              minHeight: 48,
              opacity: isCheckingSupabaseDirect ? 0.6 : 1,
              paddingHorizontal: spacing.md,
            }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>
              {isCheckingSupabaseDirect ? 'Checking…' : 'Check Saved-Outfits Payload Size'}
            </AppText>
          </Pressable>
          <Pressable
            disabled={isCheckingSupabaseDirect}
            onPress={() => void cleanupLegacySketches()}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              justifyContent: 'center',
              minHeight: 48,
              opacity: isCheckingSupabaseDirect ? 0.6 : 1,
              paddingHorizontal: spacing.md,
            }}>
            <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>
              {isCheckingSupabaseDirect ? 'Working…' : 'Clean Up Legacy Sketch Data'}
            </AppText>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Pressable
              onPress={() => void viewAuthEventLog()}
              style={{
                alignItems: 'center',
                backgroundColor: theme.colors.subtleSurface,
                borderColor: theme.colors.border,
                borderRadius: radius.sm,
                borderWidth: 1,
                flex: 1,
                justifyContent: 'center',
                minHeight: 48,
                paddingHorizontal: spacing.md,
              }}>
              <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>View Auth Event Log</AppText>
            </Pressable>
            <Pressable
              onPress={() => void resetAuthEventLog()}
              style={{
                alignItems: 'center',
                backgroundColor: theme.colors.subtleSurface,
                borderColor: theme.colors.border,
                borderRadius: radius.sm,
                borderWidth: 1,
                justifyContent: 'center',
                minHeight: 48,
                paddingHorizontal: spacing.md,
              }}>
              <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 13 }}>Clear</AppText>
            </Pressable>
          </View>
          {authEventLogMessage ? (
            <AppText tone="muted" style={{ fontSize: 12 }}>{authEventLogMessage}</AppText>
          ) : null}
        </View>

        {/* Sign out */}
        <Pressable
          onPress={handleLogout}
          style={{
            alignItems: 'center',
            borderColor: theme.colors.danger,
            borderRadius: radius.sm,
            borderWidth: 1,
            justifyContent: 'center',
            minHeight: 50,
            paddingHorizontal: spacing.lg,
          }}>
          <AppText style={{
            color: theme.colors.danger,
            fontFamily: theme.fonts.sansMedium, fontWeight: '600',
            fontSize: 16,
          }}>
            Sign out
          </AppText>
        </Pressable>

      </View>
    </AppScreen>
  );
}

