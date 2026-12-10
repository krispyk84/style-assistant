import { useEffect, useRef, useState } from 'react';

import { loadAppSettings, saveAppSettings } from '@/lib/app-settings-storage';
import type { CreateLookInput, LookTierSlug } from '@/types/look-request';
import type { WeatherSeason } from '@/types/weather';

export type LookCount = 1 | 2 | 3;

export function useCreateLookRequestForm(
  initialValue: CreateLookInput,
  options?: {
    initialLookCount?: LookCount;
    /**
     * Remember this brief's formality + closet-only choice for next time, and
     * hydrate from the last-remembered values on mount (DESIGN.md's
     * "intelligent defaults" rule). Only true for a genuinely fresh brief —
     * a swap/build-around-a-piece entry already has its own deliberate
     * route-driven values that must never be silently overridden.
     */
    rememberDefaults?: boolean;
  },
) {
  const rememberDefaults = options?.rememberDefaults ?? false;

  const [vibeKeywords, setVibeKeywords] = useState(initialValue.vibeKeywords ?? '');
  const [selectedTiers, setSelectedTiers] = useState<LookTierSlug[]>(initialValue.selectedTiers);
  const [tierError, setTierError] = useState<string | null>(null);
  const [selectedSeason, setSelectedSeason] = useState<WeatherSeason | null>(initialValue.manualSeason ?? null);
  const [includeBag, setIncludeBag] = useState<boolean>(initialValue.includeBag ?? false);
  const [includeHat, setIncludeHat] = useState<boolean>(initialValue.includeHat ?? false);
  const [closetOnly, setClosetOnly] = useState<boolean>(initialValue.closetOnly ?? false);
  // Wardrobe scope (C04) — the wardrobe this brief draws pieces from, or
  // null for All my closet. A wardrobe choice is per-brief: it is NOT
  // remembered in app settings (unlike formality/closetOnly above), so a
  // fresh brief always starts at All my closet. A wardrobe implies
  // closet-only pairing — selecting one forces the toggle on, and turning
  // the toggle off clears the wardrobe.
  const [collectionId, setCollectionId] = useState<string | null>(initialValue.collectionId ?? null);
  const [additionalDetails, setAdditionalDetails] = useState<string>(initialValue.additionalDetails ?? '');
  // One disclosure for every secondary setting (Season / Style / Accessories /
  // Additional instructions) — DESIGN.md's Preferences consolidation, replacing
  // four separate collapsible sections. Auto-expands if the form was pre-filled.
  const [isPreferencesExpanded, setIsPreferencesExpanded] = useState(() =>
    !!(
      initialValue.vibeKeywords?.trim() ||
      initialValue.includeBag ||
      initialValue.includeHat ||
      initialValue.additionalDetails?.trim() ||
      initialValue.manualSeason
    ),
  );
  // Same-tier variation count — only meaningful when exactly one tier is selected.
  const [lookCount, setLookCount] = useState<LookCount>(options?.initialLookCount ?? 1);

  const hasHydratedRef = useRef(false);

  // Hydrate the remembered formality/closet-only choice once, on mount.
  useEffect(() => {
    if (!rememberDefaults || hasHydratedRef.current) return;
    hasHydratedRef.current = true;
    void loadAppSettings().then((settings) => {
      if (settings.lastStylingFormality?.length) setSelectedTiers(settings.lastStylingFormality);
      if (typeof settings.lastStylingClosetOnly === 'boolean') setClosetOnly(settings.lastStylingClosetOnly);
    });
  }, [rememberDefaults]);

  // ...and remember the latest choice as the user changes it.
  useEffect(() => {
    if (!rememberDefaults || !hasHydratedRef.current) return;
    void saveAppSettings({ lastStylingFormality: selectedTiers, lastStylingClosetOnly: closetOnly });
  }, [rememberDefaults, selectedTiers, closetOnly]);

  // When the user selects more than one tier, force back to a single look — the
  // multi-look option is only valid for a single-tier brief (see totalLookCount
  // below for what a multi-tier brief requests instead: one look per tier).
  useEffect(() => {
    if (selectedTiers.length !== 1 && lookCount !== 1) {
      setLookCount(1);
    }
  }, [selectedTiers.length, lookCount]);

  function toggleTier(tier: LookTierSlug) {
    setSelectedTiers((current) => {
      const next = current.includes(tier) ? current.filter((item) => item !== tier) : [...current, tier];
      return next;
    });
    setTierError(null);
  }

  function toggleVibeKeyword(keyword: string) {
    setVibeKeywords((current) => {
      const parts = current
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      const idx = parts.findIndex((k) => k.toLowerCase() === keyword.toLowerCase());
      if (idx >= 0) {
        parts.splice(idx, 1);
      } else {
        parts.push(keyword);
      }
      return parts.join(', ');
    });
  }

  // The actual number of outfits this brief will request — one per tier when
  // several formalities are selected (today's additive generation model; see
  // DESIGN.md), or the chosen look count for a single-tier brief. Drives the
  // primary button's label and the "Number of looks" section's helper copy.
  const totalLookCount = selectedTiers.length > 1 ? selectedTiers.length : lookCount;

  function toggleClosetOnly() {
    // Turning closet-only off clears the wardrobe choice — a wardrobe
    // implies closet-only, so it cannot outlive the toggle.
    if (closetOnly) setCollectionId(null);
    setClosetOnly((v) => !v);
  }

  function selectCollection(nextCollectionId: string | null) {
    setCollectionId(nextCollectionId);
    // A wardrobe choice implies closet-only pairing.
    if (nextCollectionId) setClosetOnly(true);
  }

  return {
    // State
    vibeKeywords,
    selectedTiers,
    tierError,
    selectedSeason,
    includeBag,
    includeHat,
    closetOnly,
    collectionId,
    additionalDetails,
    isPreferencesExpanded,
    lookCount,
    totalLookCount,
    // Setters
    setVibeKeywords,
    setIsPreferencesExpanded,
    setTierError,
    setSelectedSeason,
    setAdditionalDetails,
    setLookCount,
    selectCollection,
    // Mutations
    toggleTier,
    toggleVibeKeyword,
    toggleIncludeBag: () => setIncludeBag((v) => !v),
    toggleIncludeHat: () => setIncludeHat((v) => !v),
    toggleClosetOnly,
  };
}
