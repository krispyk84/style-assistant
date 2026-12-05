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

  // Sketch model override (lib/closet-ai/closet-sketch-service.ts) -- an
  // escape hatch, not a secret, since OpenAI's model catalog varies by
  // account and drifts over time (the shipped default turned out not to
  // be a real callable model on a real account). Empty = use the app's
  // built-in default.
  const [sketchModelOverride, setSketchModelOverride] = useState('');
  const [sketchModelMessage, setSketchModelMessage] = useState<string | null>(null);

  async function saveSketchModelOverride() {
    await saveAppSettings({ sketchModelOverride: sketchModelOverride.trim() });
    setSketchModelMessage(sketchModelOverride.trim() ? 'Saved.' : 'Cleared — using the app default.');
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
      setSketchModelOverride(s.sketchModelOverride ?? '');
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
    sketchModelOverride, setSketchModelOverride, sketchModelMessage, saveSketchModelOverride,
  };
}
