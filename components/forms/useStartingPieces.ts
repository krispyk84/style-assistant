import { useEffect, useRef, useState } from 'react';

import { useUploadedImage } from '@/hooks/use-uploaded-image';
import { useWardrobes } from '@/hooks/use-wardrobes';
import { closetService } from '@/services/closet';
import type { ClosetItem } from '@/types/closet';
import type { LookAnchorItem } from '@/types/look-request';
import { shouldDiscardDraftItem } from './starting-piece-draft';
import { useAnchorWardrobeScope } from './use-anchor-wardrobe-scope';

// ── Starting Pieces — Style a Piece's image-first anchor-item picker ──────────
//
// A dedicated hook (not the shared useAnchorItemsForm, which "Ask a Stylist"
// also relies on) so this redesign can change the empty-state/entry-point
// behavior for Style a Piece without touching that other, unrelated flow.
// Unlike the old per-card pickers, there is ONE shared useUploadedImage
// instance here for the whole section — a `targetRef` says which item (or
// `null` for "append a new one") the next picked/uploaded photo belongs to,
// consulted by two effects that react to the shared picker's own `image`
// (immediate local preview) and `uploadedImage` (final persisted asset)
// state changing, mirroring AnchorItemCard's existing effect-driven pattern
// one level up instead of reinventing it per card.

export const MAX_STARTING_PIECES = 5;

function createDraftId(): string {
  return `starting-piece-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * `collectionId`: the brief's wardrobe scope (C04) — when set, the closet
 * picker defaults to that wardrobe's members only, with a visible "Show
 * all closet items" escape hatch, via the shared useAnchorWardrobeScope.
 */
export function useStartingPieces(initialItems: LookAnchorItem[] = [], collectionId: string | null = null) {
  const [items, setItems] = useState<LookAnchorItem[]>(initialItems);
  const [anchorError, setAnchorError] = useState<string | null>(null);
  const [allClosetItems, setClosetItems] = useState<ClosetItem[]>([]);
  // True once the closet list has loaded — closet readiness (and therefore
  // the closet-only state the form states, D03/#52) is unknown before then.
  const [isClosetLoaded, setIsClosetLoaded] = useState(false);
  const [isClosetPickerVisible, setIsClosetPickerVisible] = useState(false);
  const [isAddMenuVisible, setIsAddMenuVisible] = useState(false);
  const [sheetItemId, setSheetItemId] = useState<string | null>(null);
  // "Save this piece to my closet" — only ever offered for the first piece,
  // and only once it has a real (non-closet-ref) photo of its own, matching
  // the prior AnchorItemCard behavior this preserves.
  const [shouldAddAnchorToCloset, setShouldAddAnchorToCloset] = useState(false);

  // null = the next pick appends a brand-new piece; a real id = replacing
  // that existing piece's photo (from the detail sheet).
  const closetTargetRef = useRef<string | null>(null);
  const uploadTargetRef = useRef<string | null>(null);

  const uploaded = useUploadedImage('anchor-item');

  useEffect(() => {
    void closetService.getItems().then((r) => {
      if (r.success && r.data) {
        setClosetItems(r.data.items);
        setIsClosetLoaded(true);
      }
    });
  }, []);

  const anchorClosetItemIds = items
    .map((item) => (item.uploadedImage?.storageProvider === 'closet-ref' ? item.uploadedImage.id : null))
    .filter((id): id is string => id != null);

  const wardrobeScope = useAnchorWardrobeScope({ collectionId, closetItems: allClosetItems, anchorClosetItemIds });
  const { getName } = useWardrobes();
  const wardrobeName = collectionId ? getName(collectionId) : null;

  function canAddMore() {
    return items.length < MAX_STARTING_PIECES;
  }

  const primaryItem = items[0];
  const canOfferSaveToClosetForPrimary =
    primaryItem?.uploadedImage != null && primaryItem.uploadedImage.storageProvider !== 'closet-ref';

  // Reset the checkbox if the first piece no longer has a photo of its own
  // (removed, or replaced with a closet-sourced one that's already owned).
  useEffect(() => {
    if (!canOfferSaveToClosetForPrimary) setShouldAddAnchorToCloset(false);
  }, [canOfferSaveToClosetForPrimary]);

  // Shows the picked photo immediately (before upload finishes) — creating
  // the new item's slot here, on first sight of the local asset, rather
  // than waiting for the upload to resolve.
  useEffect(() => {
    if (!uploaded.image) return;
    const targetId = uploadTargetRef.current;
    if (targetId) {
      setItems((current) => current.map((item) =>
        item.id === targetId ? { ...item, image: uploaded.image, uploadedImage: null, brand: undefined } : item,
      ));
    } else {
      const id = createDraftId();
      uploadTargetRef.current = id;
      setItems((current) => (current.length >= MAX_STARTING_PIECES ? current : [...current, { id, description: '', image: uploaded.image, uploadedImage: null }]));
    }
    setAnchorError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploaded.image]);

  // Patches in the final persisted asset once the upload completes.
  useEffect(() => {
    if (!uploaded.uploadedImage) return;
    const targetId = uploadTargetRef.current;
    if (!targetId) return;
    setItems((current) => current.map((item) => (item.id === targetId ? { ...item, uploadedImage: uploaded.uploadedImage } : item)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploaded.uploadedImage]);

  function openAddMenu() {
    if (!canAddMore()) return;
    setIsAddMenuVisible(true);
  }
  function closeAddMenu() {
    setIsAddMenuVisible(false);
  }

  function openClosetPicker(targetId: string | null = null) {
    if (!targetId && !canAddMore()) return;
    closetTargetRef.current = targetId;
    setIsAddMenuVisible(false);
    setIsClosetPickerVisible(true);
  }
  function closeClosetPicker() {
    closetTargetRef.current = null;
    setIsClosetPickerVisible(false);
  }

  function handleClosetItemSelected(closetItem: ClosetItem) {
    void closetService.recordAnchorUsed(closetItem.id);
    const imageUrl = closetItem.sketchImageUrl ?? closetItem.uploadedImageUrl ?? '';
    const patch: Partial<LookAnchorItem> = {
      description: closetItem.title,
      brand: closetItem.brand || undefined,
      fitStatus: closetItem.fitStatus ?? undefined,
      image: null,
      uploadedImage: imageUrl
        ? {
            id: closetItem.id,
            category: 'anchor-item' as const,
            storageProvider: 'closet-ref' as const,
            storageKey: imageUrl,
            publicUrl: imageUrl,
            originalFilename: null,
            mimeType: null,
            sizeBytes: null,
            width: null,
            height: null,
            createdAt: new Date().toISOString(),
          }
        : null,
    };
    const targetId = closetTargetRef.current;
    closetTargetRef.current = null;
    setItems((current) => {
      if (targetId) return current.map((item) => (item.id === targetId ? { ...item, ...patch } : item));
      if (current.length >= MAX_STARTING_PIECES) return current;
      return [...current, { id: createDraftId(), ...patch } as LookAnchorItem];
    });
    setAnchorError(null);
    setIsClosetPickerVisible(false);
  }

  function openCamera(targetId: string | null = null) {
    if (uploaded.isUploading) return;
    if (!targetId && !canAddMore()) return;
    uploadTargetRef.current = targetId;
    setIsAddMenuVisible(false);
    void uploaded.takePhoto();
  }

  function openLibrary(targetId: string | null = null) {
    if (uploaded.isUploading) return;
    if (!targetId && !canAddMore()) return;
    uploadTargetRef.current = targetId;
    setIsAddMenuVisible(false);
    void uploaded.pickFromLibrary();
  }

  function openDescribeNew() {
    if (!canAddMore()) return;
    const id = createDraftId();
    setItems((current) => [...current, { id, description: '', image: null, uploadedImage: null }]);
    setIsAddMenuVisible(false);
    setSheetItemId(id);
  }

  function openSheetFor(id: string) {
    setSheetItemId(id);
  }

  // A describe-only draft that's closed without ever being given a
  // description or a photo is discarded — it never becomes a visible,
  // "populated but empty" piece (the exact bug this redesign fixes).
  function closeSheet() {
    setItems((current) => {
      const item = current.find((i) => i.id === sheetItemId);
      if (shouldDiscardDraftItem(item)) {
        return current.filter((i) => i.id !== item!.id);
      }
      return current;
    });
    setSheetItemId(null);
  }

  function updateSheetItemDescription(text: string) {
    if (!sheetItemId) return;
    setItems((current) => current.map((item) => (item.id === sheetItemId ? { ...item, description: text } : item)));
    setAnchorError(null);
  }

  function removeSheetItem() {
    if (!sheetItemId) return;
    setItems((current) => current.filter((item) => item.id !== sheetItemId));
    setSheetItemId(null);
  }

  const sheetItem = items.find((item) => item.id === sheetItemId) ?? null;
  const showSaveToClosetForSheetItem = sheetItem != null && sheetItem.id === primaryItem?.id && canOfferSaveToClosetForPrimary;

  return {
    items,
    anchorError,
    closetItems: wardrobeScope.displayedClosetItems,
    isClosetLoaded,
    showAllCloset: wardrobeScope.showAllCloset,
    toggleShowAllCloset: wardrobeScope.toggleShowAllCloset,
    wardrobeName,
    isAnchorOutsideWardrobe: wardrobeScope.isOutsideWardrobe,
    acknowledgedOutsideWardrobe: wardrobeScope.acknowledgedOutsideWardrobe,
    acknowledgeOutsideWardrobe: wardrobeScope.acknowledgeOutsideWardrobe,
    isClosetPickerVisible,
    isAddMenuVisible,
    sheetItem,
    isUploading: uploaded.isUploading,
    shouldAddAnchorToCloset,
    showSaveToClosetForSheetItem,
    toggleShouldAddAnchorToCloset: () => setShouldAddAnchorToCloset((v) => !v),
    setAnchorError,
    canAddMore,
    openAddMenu,
    closeAddMenu,
    openClosetPicker,
    closeClosetPicker,
    handleClosetItemSelected,
    openCamera,
    openLibrary,
    openDescribeNew,
    openSheetFor,
    closeSheet,
    updateSheetItemDescription,
    removeSheetItem,
    replaceSheetItemPhotoFromCamera: () => sheetItemId && openCamera(sheetItemId),
    replaceSheetItemPhotoFromLibrary: () => sheetItemId && openLibrary(sheetItemId),
    replaceSheetItemPhotoFromCloset: () => sheetItemId && openClosetPicker(sheetItemId),
  };
}
