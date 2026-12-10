import { useState } from 'react';

import type { LookTierSlug } from '@/types/look-request';

export function useGenerateOutfits() {
  const [isOpen, setIsOpen] = useState(false);
  const [formality, setFormality] = useState<LookTierSlug>('smart-casual');
  const [count, setCount] = useState<1 | 3 | 5>(5);
  const [additionalDetails, setAdditionalDetails] = useState('');
  // Wardrobe scope (C04) — null for All my closet. Per-modal-open: a
  // fresh Build-from-closet brief always starts at All my closet.
  const [collectionId, setCollectionId] = useState<string | null>(null);

  function open() {
    setFormality('smart-casual');
    setCount(5);
    setAdditionalDetails('');
    setCollectionId(null);
    setIsOpen(true);
  }

  function close() {
    setIsOpen(false);
  }

  return { isOpen, open, close, formality, setFormality, count, setCount, additionalDetails, setAdditionalDetails, collectionId, setCollectionId };
}
