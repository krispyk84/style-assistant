import { useState } from 'react';

import type { LookTierSlug } from '@/types/look-request';

export function useGenerateOutfits() {
  const [isOpen, setIsOpen] = useState(false);
  const [formality, setFormality] = useState<LookTierSlug>('smart-casual');
  const [count, setCount] = useState<1 | 3 | 5>(5);
  const [additionalDetails, setAdditionalDetails] = useState('');

  function open() {
    setFormality('smart-casual');
    setCount(5);
    setAdditionalDetails('');
    setIsOpen(true);
  }

  function close() {
    setIsOpen(false);
  }

  return { isOpen, open, close, formality, setFormality, count, setCount, additionalDetails, setAdditionalDetails };
}
