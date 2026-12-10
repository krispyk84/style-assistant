import AsyncStorage from '@react-native-async-storage/async-storage';

import type { LookTierSlug } from '@/types/look-request';
import type { ClosetAuditMode } from '@/domain/closet/closet-audit';

const STORAGE_KEY = 'style-assistant/app-settings';

export type AppSettings = {
  /** 0 = most forgiving (broad color families), 100 = most precise (exact shade match). Default: 50. */
  closetMatchSensitivity: number;
  /** 0 = safe/classic, 100 = very trendy. Default: 50 (balanced). Sent with every outfit generation request. */
  trendiness: number;
  /** 0 = always the single best-fit fragrance, 100 = widest rotation among strong fits. Default: 50 (balanced). Sent with every outfit generation request. */
  fragranceVariety: number;
  /** Last size entered when saving a closet item — used to pre-fill the Size field. */
  lastUsedSize?: string;
  /** Appearance mode: 'light', 'dark', or 'system'. Default: 'system'. */
  appearanceMode?: 'light' | 'dark' | 'system';
  /**
   * BYOK model configuration overrides (lib/ai/model-config.ts) -- OpenAI's
   * model catalog changes over time and varies by account, so a hardcoded
   * default baked into the app can go stale (confirmed directly: the
   * shipped default for closet item sketches, 'gpt-image-1-mini', turned
   * out to already be retired by the time a real device hit it). Each
   * field empty/unset means "use the app's built-in default." See
   * model-config.ts for the actual defaults and resolution logic.
   */
  garmentSketchModelOverride?: string;
  garmentSketchQualityOverride?: ImageQuality;
  outfitSketchModelOverride?: string;
  outfitSketchQualityOverride?: ImageQuality;
  textModelOverride?: string;
  /** Comma-separated, tried in order after the primary model when it's reported retired/unavailable. */
  imageModelFallbacksOverride?: string;
  /**
   * Closet grid density preference (Craft Pass 08, WP3): 2 = detailed
   * editorial, 3 = everyday (default), 4 = rapid scanning. Stored as a
   * plain number — it is untrusted persisted data, so readers must coerce
   * it through `coerceClosetDensity` (`app/(app)/closet-grid-utils.ts`)
   * before use; anything outside 2/3/4 falls back to 3.
   */
  closetDensity?: number;
  /**
   * Remembered from the last time the "Style a piece" brief was submitted —
   * DESIGN.md's "intelligent defaults" rule (a styling brief shouldn't make
   * the user re-declare the same formality/closet-only choice every time).
   * Defaults to Smart Casual / off on first use (see DEFAULT_SETTINGS).
   */
  lastStylingFormality?: LookTierSlug[];
  lastStylingClosetOnly?: boolean;
  /**
   * Remembered wardrobe (collection) scope per generation flow — Wardrobe-
   * aware generation pass (Dec 2026): each flow starts at the wardrobe it
   * was last used with rather than always resetting to "All my closet."
   * `null` means "All my closet" was the last choice; `undefined` means
   * never set (first use). A flow's own explicit auto-select (e.g. the
   * wardrobe currently being browsed in Closet) always takes priority over
   * this remembered value — see each flow's seeding logic.
   */
  lastBuildFromClosetCollectionId?: string | null;
  lastStylingCollectionId?: string | null;
  lastStylistCollectionId?: string | null;
  lastTripCollectionId?: string | null;
  /**
   * Wardrobe audit mode (Item 2 P1): 'unset' until Karim picks —
   * analysis may fill the review queue, but nothing is ever applied to
   * closet_items while unset. 'auto-apply' writes sanitized suggestions
   * straight to the item rows; 'review-queue' leaves them pending for
   * per-item approval. Defaults to 'unset'.
   */
  closetAuditMode?: ClosetAuditMode;
};

/** OpenAI's current Images API quality tiers (gpt-image-2.5/2.6 models). */
export type ImageQuality = 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'auto';

const DEFAULT_SETTINGS: AppSettings = {
  closetMatchSensitivity: 50,
  trendiness: 50,
  fragranceVariety: 50,
  closetDensity: 3,
  lastStylingFormality: ['smart-casual'],
  lastStylingClosetOnly: false,
  closetAuditMode: 'unset',
};

export async function loadAppSettings(): Promise<AppSettings> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Merges into the existing stored settings. Pass only the fields you want to
 * change — other fields are preserved. Avoids the previous footgun where
 * `saveAppSettings({ closetMatchSensitivity: x })` would clobber every other
 * field on disk.
 */
export async function saveAppSettings(patch: Partial<AppSettings>): Promise<void> {
  const current = await loadAppSettings();
  const next: AppSettings = { ...current, ...patch };
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}
