import { useState } from 'react';

import { loadAppSettings } from '@/lib/app-settings-storage';
import { GENERATION_DEFAULT_LOOK_COUNT } from '@/lib/generation-commitment';
import type { LookTierSlug } from '@/types/look-request';

export function useGenerateOutfits() {
  const [isOpen, setIsOpen] = useState(false);
  const [formality, setFormality] = useState<LookTierSlug>('smart-casual');
  // D02: the shared default (3), not the previous 5 — 1/3/5 stay the choices.
  const [count, setCount] = useState<1 | 3 | 5>(GENERATION_DEFAULT_LOOK_COUNT);
  const [additionalDetails, setAdditionalDetails] = useState('');
  // Wardrobe scope (C04) — null for All my closet.
  const [collectionId, setCollectionId] = useState<string | null>(null);

  /**
   * Wardrobe-aware generation pass (Dec 2026): `initialCollectionId` lets a
   * caller that already knows which wardrobe is in context (e.g. the
   * Closet screen's currently-browsed wardrobe) auto-select it. Omitted —
   * the global Create sheet has no such context — falls back to the
   * remembered `lastBuildFromClosetCollectionId` from the last time this
   * modal was submitted, rather than always resetting to All my closet.
   */
  function open(initialCollectionId?: string | null) {
    setFormality('smart-casual');
    setCount(GENERATION_DEFAULT_LOOK_COUNT);
    setAdditionalDetails('');
    if (initialCollectionId !== undefined) {
      setCollectionId(initialCollectionId);
    } else {
      setCollectionId(null);
      void loadAppSettings().then((settings) => setCollectionId(settings.lastBuildFromClosetCollectionId ?? null));
    }
    setIsOpen(true);
  }

  function close() {
    setIsOpen(false);
  }

  return { isOpen, open, close, formality, setFormality, count, setCount, additionalDetails, setAdditionalDetails, collectionId, setCollectionId };
}
