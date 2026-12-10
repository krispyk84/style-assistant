import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { useAppSession } from '@/hooks/use-app-session';
import { APP_VERSION } from '@/lib/app-version';
import { loadAppSettings, saveAppSettings } from '@/lib/app-settings-storage';
import { fetchCloudBackupStatus } from '@/lib/cloud-backup-status';
import { clearAuthEventLog, getAuthEventLog } from '@/lib/auth-event-log';
import { cleanupLegacySketchData } from '@/lib/legacy-sketch-cleanup';
import { checkSupabaseTablesDirectly, measureSavedOutfitsPayload } from '@/lib/supabase-diagnostics';
import { loadWeatherContext } from '@/lib/weather-storage';
import { usageService } from '@/services/usage';
import { seasonalTrendsService } from '@/services/seasonal-trends';
import type { FashionGender } from '@/types/api';
import type { Hemisphere } from '@/types/weather';
import { getOpenAiApiKey, setOpenAiApiKey, clearOpenAiApiKey } from '@/lib/ai/api-key-store';
import { openAiClient } from '@/lib/ai/openai-client';
import { resolveModelConfig, type ImageQuality } from '@/lib/ai/model-config';

const VALID_QUALITIES: ImageQuality[] = ['low', 'medium', 'high', 'xhigh', 'max', 'auto'];

// ── Constants ──────────────────────────────────────────────────────────────────

export const appVersion = APP_VERSION;

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useSettings() {
  const { profile } = useAppSession();
  const [sensitivity, setSensitivity] = useState(50);
  const [trendiness, setTrendiness] = useState(50);
  const [fragranceVariety, setFragranceVariety] = useState(50);
  const [monthlyAiCost, setMonthlyAiCost] = useState<number | null>(null);
  const [isRefreshingTrends, setIsRefreshingTrends] = useState(false);
  const [trendsRefreshMessage, setTrendsRefreshMessage] = useState<string | null>(null);
  const [isCheckingCloudBackup, setIsCheckingCloudBackup] = useState(false);
  const [cloudBackupMessage, setCloudBackupMessage] = useState<string | null>(null);
  const [isCheckingSupabaseDirect, setIsCheckingSupabaseDirect] = useState(false);
  const [supabaseDirectMessage, setSupabaseDirectMessage] = useState<string | null>(null);
  const [authEventLogMessage, setAuthEventLogMessage] = useState<string | null>(null);

  // BYOK (architecture assessment §6/§7) -- the key is read from Keychain
  // on mount so the field shows whether one is already saved, but the
  // field itself is never pre-filled with the actual key value (shown as
  // a masked placeholder instead) to avoid putting it in plain view/React
  // state any longer than the user is actively editing it.
  const [hasOpenAiApiKey, setHasOpenAiApiKey] = useState(false);
  const [openAiApiKeyDraft, setOpenAiApiKeyDraft] = useState('');
  const [openAiApiKeyMessage, setOpenAiApiKeyMessage] = useState<string | null>(null);

  // AI model configuration (lib/ai/model-config.ts) -- an escape hatch,
  // not a secret, since OpenAI's model catalog varies by account and
  // drifts over time (the shipped default for closet sketches,
  // 'gpt-image-1-mini', turned out to already be retired on a real
  // account). Every field empty = use the app's built-in default (shown
  // as the placeholder).
  const [garmentModel, setGarmentModel] = useState('');
  const [garmentQuality, setGarmentQuality] = useState('');
  const [outfitModel, setOutfitModel] = useState('');
  const [outfitQuality, setOutfitQuality] = useState('');
  const [textModel, setTextModel] = useState('');
  const [imageFallbacks, setImageFallbacks] = useState('');
  const [modelConfigMessage, setModelConfigMessage] = useState<string | null>(null);
  const [isValidatingModels, setIsValidatingModels] = useState(false);
  const [modelValidationMessage, setModelValidationMessage] = useState<string | null>(null);

  async function saveModelConfig() {
    const trimmedGarmentQuality = garmentQuality.trim();
    const trimmedOutfitQuality = outfitQuality.trim();
    if (trimmedGarmentQuality && !VALID_QUALITIES.includes(trimmedGarmentQuality as ImageQuality)) {
      setModelConfigMessage(`Garment quality must be one of: ${VALID_QUALITIES.join(', ')}.`);
      return;
    }
    if (trimmedOutfitQuality && !VALID_QUALITIES.includes(trimmedOutfitQuality as ImageQuality)) {
      setModelConfigMessage(`Outfit quality must be one of: ${VALID_QUALITIES.join(', ')}.`);
      return;
    }
    await saveAppSettings({
      garmentSketchModelOverride: garmentModel.trim(),
      garmentSketchQualityOverride: (trimmedGarmentQuality || undefined) as ImageQuality | undefined,
      outfitSketchModelOverride: outfitModel.trim(),
      outfitSketchQualityOverride: (trimmedOutfitQuality || undefined) as ImageQuality | undefined,
      textModelOverride: textModel.trim(),
      imageModelFallbacksOverride: imageFallbacks.trim(),
    });
    setModelConfigMessage('Saved.');
  }

  async function resetModelConfigToDefaults() {
    setGarmentModel('');
    setGarmentQuality('');
    setOutfitModel('');
    setOutfitQuality('');
    setTextModel('');
    setImageFallbacks('');
    await saveAppSettings({
      garmentSketchModelOverride: '',
      garmentSketchQualityOverride: undefined,
      outfitSketchModelOverride: '',
      outfitSketchQualityOverride: undefined,
      textModelOverride: '',
      imageModelFallbacksOverride: '',
    });
    setModelConfigMessage('Reset to built-in defaults.');
  }

  /**
   * Hits GET /v1/models with the stored API key and checks the currently
   * resolved (override-or-default) models against it -- surfaces a
   * retired/unavailable model from Settings directly, instead of only
   * discovering it the next time a real sketch generation fails.
   */
  async function validateModels() {
    setIsValidatingModels(true);
    setModelValidationMessage(null);
    try {
      const [available, config] = await Promise.all([openAiClient.listModels(), resolveModelConfig()]);
      const availableSet = new Set(available);
      const toCheck: Array<{ label: string; id: string }> = [
        { label: 'Garment/accessory sketch', id: config.garmentSketchModel },
        { label: 'Full outfit sketch', id: config.outfitSketchModel },
        { label: 'Text/analysis', id: config.textModel },
        ...config.imageModelFallbacks.map((id, i) => ({ label: `Fallback ${i + 1}`, id })),
      ];
      setModelValidationMessage(
        toCheck.map(({ label, id }) => `${availableSet.has(id) ? '✓' : '✗'} ${label}: ${id}`).join('\n'),
      );
    } catch (error) {
      setModelValidationMessage(`Error: ${error instanceof Error ? error.message : 'Unknown error.'}`);
    }
    setIsValidatingModels(false);
  }

  useEffect(() => {
    void getOpenAiApiKey().then((key) => setHasOpenAiApiKey(Boolean(key)));
  }, []);

  async function saveOpenAiApiKeyDraft() {
    const trimmed = openAiApiKeyDraft.trim();
    if (!trimmed) {
      setOpenAiApiKeyMessage('Enter a key first.');
      return;
    }
    await setOpenAiApiKey(trimmed);
    setHasOpenAiApiKey(true);
    setOpenAiApiKeyDraft('');
    setOpenAiApiKeyMessage('Saved.');
  }

  async function removeOpenAiApiKey() {
    await clearOpenAiApiKey();
    setHasOpenAiApiKey(false);
    setOpenAiApiKeyMessage('Removed.');
  }

  useEffect(() => {
    void loadAppSettings().then((s) => {
      setSensitivity(s.closetMatchSensitivity);
      setTrendiness(s.trendiness);
      setFragranceVariety(s.fragranceVariety);
      setGarmentModel(s.garmentSketchModelOverride ?? '');
      setGarmentQuality(s.garmentSketchQualityOverride ?? '');
      setOutfitModel(s.outfitSketchModelOverride ?? '');
      setOutfitQuality(s.outfitSketchQualityOverride ?? '');
      setTextModel(s.textModelOverride ?? '');
      setImageFallbacks(s.imageModelFallbacksOverride ?? '');
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      void usageService.getMonthlyTotal().then((r) => {
        if (isMounted && r.success && r.data) setMonthlyAiCost(r.data.totalCostUsd);
      });
      return () => { isMounted = false; };
    }, [])
  );

  async function persistSensitivity(value: number) {
    await saveAppSettings({ closetMatchSensitivity: value });
  }

  async function persistTrendiness(value: number) {
    await saveAppSettings({ trendiness: value });
  }

  async function persistFragranceVariety(value: number) {
    await saveAppSettings({ fragranceVariety: value });
  }

  async function refreshSeasonalTrends() {
    setIsRefreshingTrends(true);
    setTrendsRefreshMessage(null);
    try {
      const weatherContext = await loadWeatherContext();
      const hemisphere: Hemisphere = weatherContext?.hemisphere ?? 'northern';
      const fashionGender: FashionGender = profile.gender === 'woman' ? 'womenswear' : 'menswear';
      const response = await seasonalTrendsService.refresh({
        fashionGender,
        hemisphere,
        region: weatherContext?.countryCode ?? undefined,
      });
      setTrendsRefreshMessage(
        response.success
          ? 'Refresh requested — new trends will be available shortly.'
          : (response.error?.message ?? 'Could not request a refresh.'),
      );
    } catch {
      setTrendsRefreshMessage('Could not request a refresh.');
    }
    setIsRefreshingTrends(false);
  }

  async function checkCloudBackupStatus() {
    setIsCheckingCloudBackup(true);
    setCloudBackupMessage(null);
    try {
      const result = await fetchCloudBackupStatus();
      if (!result.ok) {
        setCloudBackupMessage(`Error: ${result.message}`);
      } else {
        const s = result.status;
        setCloudBackupMessage(
          [
            `Saved outfits: ${s.savedOutfitsInCloud}`,
            `Closet items: ${s.closetItemsInCloud}`,
            `Week plan: ${s.weekPlanInCloud}`,
            `Closet-outfit favourites: ${s.closetOutfitFavouritesInCloud}`,
            `Closet-outfit week plan: ${s.closetOutfitWeekPlanInCloud}`,
            `Visible tables: ${Array.isArray(s.visibleTables) ? s.visibleTables.join(', ') : s.visibleTables}`,
          ].join('\n'),
        );
      }
    } catch (error) {
      setCloudBackupMessage(`Error: ${error instanceof Error ? error.message : 'Unknown error.'}`);
    }
    setIsCheckingCloudBackup(false);
  }

  async function checkSupabaseDirectStatus() {
    setIsCheckingSupabaseDirect(true);
    setSupabaseDirectMessage(null);
    try {
      const result = await checkSupabaseTablesDirectly();
      const describe = (label: string, r: { count: number | null; error: string | null }) =>
        r.error ? `${label}: error — ${r.error}` : `${label}: ${r.count ?? 0}`;
      setSupabaseDirectMessage(
        [
          `Supabase user id: ${result.supabaseUserId ?? 'none'}`,
          describe('Saved outfits', result.savedOutfits),
          describe('Closet items', result.closetItems),
          describe('Week plan', result.weekPlan),
          `Unfiltered saved_outfits (mirrors production code path): ${result.unfilteredSavedOutfitsCount}`,
          `Local AsyncStorage saved-outfits count: ${result.localSavedOutfitsCount}`,
        ].join('\n'),
      );
    } catch (error) {
      setSupabaseDirectMessage(`Error: ${error instanceof Error ? error.message : 'Unknown error.'}`);
    }
    setIsCheckingSupabaseDirect(false);
  }

  async function checkPayloadSize() {
    setIsCheckingSupabaseDirect(true);
    setSupabaseDirectMessage(null);
    try {
      setSupabaseDirectMessage(await measureSavedOutfitsPayload());
    } catch (error) {
      setSupabaseDirectMessage(`Error: ${error instanceof Error ? error.message : 'Unknown error.'}`);
    }
    setIsCheckingSupabaseDirect(false);
  }

  async function cleanupLegacySketches() {
    setIsCheckingSupabaseDirect(true);
    setSupabaseDirectMessage('Cleaning up — this can take a little while (one row at a time)…');
    try {
      const result = await cleanupLegacySketchData();
      const describe = (label: string, r: { scanned: number; cleaned: number; errors: string[] }) =>
        `${label}: scanned ${r.scanned}, cleaned ${r.cleaned}${r.errors.length > 0 ? `, ${r.errors.length} errors — ${r.errors.slice(0, 3).join('; ')}` : ''}`;
      setSupabaseDirectMessage([describe('Saved outfits', result.savedOutfits), describe('Week plan', result.weekPlan)].join('\n'));
    } catch (error) {
      setSupabaseDirectMessage(`Error: ${error instanceof Error ? error.message : 'Unknown error.'}`);
    }
    setIsCheckingSupabaseDirect(false);
  }

  async function viewAuthEventLog() {
    const entries = await getAuthEventLog();
    setAuthEventLogMessage(
      entries.length === 0
        ? 'No auth events logged yet.'
        : entries.map((e) => `${e.at} — ${e.event}${e.userId ? ` (${e.userId.slice(0, 8)})` : ''}`).join('\n'),
    );
  }

  async function resetAuthEventLog() {
    await clearAuthEventLog();
    setAuthEventLogMessage('Log cleared.');
  }

  const sensitivityLabel =
    sensitivity >= 67
      ? 'Precise — same color family AND similar shade required'
      : sensitivity >= 34
        ? 'Balanced — same broad color family required'
        : 'Forgiving — broad color range, focus on category and style';

  const trendinessLabel =
    trendiness >= 67
      ? 'Trendy — current micro-trends, statement details, fashion-forward pieces'
      : trendiness >= 34
        ? 'Balanced — mix of timeless staples and current pieces'
        : 'Safe — established silhouettes, neutral palettes, timeless wardrobe staples';

  const fragranceVarietyLabel =
    fragranceVariety >= 67
      ? 'Variety — rotates among any fragrance that’s a strong fit for the outfit'
      : fragranceVariety >= 34
        ? 'Balanced — usually the best fit, occasionally another strong fit'
        : 'Best fit — always the single best-matching fragrance';

  return {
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
  };
}
