import { useEffect, useRef, useState } from 'react';

import { loadAppSettings, saveAppSettings } from '@/lib/app-settings-storage';
import { GENERATION_DEFAULT_LOOK_COUNT } from '@/lib/generation-commitment';
import type { CreateLookInput, LookTierSlug } from '@/types/look-request';
import type { WeatherSeason } from '@/types/weather';

// D02 (Package 03, #51): the structured 1/3/5 vocabulary, up to Style a
// piece's own ceiling of 3 (STYLE_A_PIECE_MAX_LOOKS) — so 1 or 3.
export type LookCount = 1 | 3;

export function useCreateLookRequestForm(
  initialValue: CreateLookInput,
  options?: {
    initialLookCount?: LookCount;
    /**
     * Remember this brief's formality choice for next time, and hydrate from
     * the last-remembered value on mount (DESIGN.md's "intelligent defaults"
     * rule). Only true for a genuinely fresh brief — a swap/build-around-a-
     * piece entry already has its own deliberate route-driven values that
     * must never be silently overridden. Closet-only is deliberately NOT
     * remembered any more: D03 chose intent-specific defaults over
     * "remember the last-used preference" (a stale setting can silently
     * mislead), so every fresh brief starts closet-only.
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
  // D03 (Package 03, #52): Style a piece prioritizes owned pieces, so a
  // brief starts closet-only unless the route says otherwise; turning it off
  // is the user's explicit permission to suggest unowned pieces. Closet-only
  // itself is deliberately NOT remembered across sessions (D03 superseded
  // the older "remember the last choice" behavior with this intent-specific
  // default) — only the wardrobe/collection choice below is.
  const [closetOnly, setClosetOnly] = useState<boolean>(initialValue.closetOnly ?? true);
  // Wardrobe scope (C04 + wardrobe-aware generation pass): the wardrobe
  // this brief draws pieces from, or null for All my closet. An explicit
  // route-driven value (e.g. auto-selected from the wardrobe the user was
  // browsing in Closet) always wins; otherwise, for a genuinely fresh
  // brief, it hydrates from the remembered `lastStylingCollectionId` below.
  // Unlike closet-only, the wardrobe choice IS remembered — D03 only
  // concerned closet-only's own default. A wardrobe implies
  // closet-only pairing — selecting one forces the toggle on, and turning
  // the toggle off clears the wardrobe.
  const [collectionId, setCollectionId] = useState<string | null>(initialValue.collectionId ?? null);
  const hadInitialCollectionIdRef = useRef(initialValue.collectionId != null);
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
  // Same-tier variation count — only meaningful when exactly one tier is
  // selected. Defaults to the shared D02 default (3).
  const [lookCount, setLookCount] = useState<LookCount>(options?.initialLookCount ?? GENERATION_DEFAULT_LOOK_COUNT);

  const hasHydratedRef = useRef(false);

  // Hydrate the remembered formality choice once, on mount.
  useEffect(() => {
    if (!rememberDefaults || hasHydratedRef.current) return;
    hasHydratedRef.current = true;
    void loadAppSettings().then((settings) => {
      if (settings.lastStylingFormality?.length) setSelectedTiers(settings.lastStylingFormality);
      // D03: closet-only is never hydrated from a remembered setting — it
      // always uses the intent-specific default set above. Only the
      // wardrobe/collection choice hydrates from what was last used.
      if (!hadInitialCollectionIdRef.current && settings.lastStylingCollectionId !== undefined) {
        selectCollection(settings.lastStylingCollectionId ?? null);
      }
    });
  }, [rememberDefaults]);

  // ...and remember the latest choice as the user changes it.
  useEffect(() => {
    if (!rememberDefaults || !hasHydratedRef.current) return;
    // D03: closet-only is deliberately not persisted here (see above).
    void saveAppSettings({
      lastStylingFormality: selectedTiers,
      lastStylingCollectionId: collectionId,
    });
  }, [rememberDefaults, selectedTiers, collectionId]);

  // The look-count choice is kept while several formalities are selected
  // (it simply doesn't apply — see totalLookCount) so narrowing back to one
  // formality restores it instead of silently dropping to 1. The submit
  // mapper already sends one look per tier for a multi-tier brief.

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
