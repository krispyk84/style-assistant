import { useEffect, useState } from 'react';

import { useUndoableRemove } from '@/hooks/use-undoable-remove';
import { closetService } from '@/services/closet';
import type { ClosetItem } from '@/types/closet';
import type { ClosetEditFields } from './useClosetItemEditor';

// ── Hook ───────────────────────────────────────────────────────────────────────

type Params = {
  item: ClosetItem | null;
  setError: (msg: string | null) => void;
  setIsEditing: (val: boolean) => void;
  onSaved: (item: ClosetItem) => void;
  onDeleted: (id: string) => void;
  /** Puts the item back if the user taps Undo on the removal toast. */
  onRestore: (item: ClosetItem) => void;
};

export function useClosetItemSubmit({ item, setError, setIsEditing, onSaved, onDeleted, onRestore }: Params) {
  const [isSaving, setIsSaving] = useState(false);
  const { performRemove } = useUndoableRemove();

  // ── Sketch generation / regeneration (edit mode) ──────────────────────────
  // Mirrors useSaveToClosetSubmit.ts's job/poll handling for the create flow,
  // with one addition: on success here, the new sketch is immediately
  // persisted via updateItem (the create flow instead folds sketchImageUrl
  // into its own initial saveItem call) -- there's no separate "Save" step
  // gating a regenerated sketch the way there is for a brand-new item.
  const [isGeneratingSketch, setIsGeneratingSketch] = useState(false);
  const [sketchJobId, setSketchJobId] = useState<string | null>(null);
  const [sketchError, setSketchError] = useState<string | null>(null);

  useEffect(() => {
    if (!sketchJobId) return;
    const interval = setInterval(() => {
      void closetService.getItemSketch(sketchJobId).then(async (response) => {
        if (!response.success || !response.data) return;
        if (response.data.sketchStatus === 'ready' && response.data.sketchImageUrl) {
          setIsGeneratingSketch(false);
          setSketchJobId(null);
          if (!item) return;
          const updateResult = await closetService.updateItem({ id: item.id, sketchImageUrl: response.data.sketchImageUrl });
          if (updateResult.success && updateResult.data) {
            onSaved(updateResult.data);
          } else {
            setSketchError('Sketch generated, but could not be saved. Try again.');
          }
        } else if (response.data.sketchStatus === 'failed') {
          setSketchError(response.data.sketchErrorMessage ?? 'Sketch generation failed. Please try again.');
          setIsGeneratingSketch(false);
          setSketchJobId(null);
        }
      });
    }, 3000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sketchJobId]);

  async function handleGenerateSketch(fields: ClosetEditFields) {
    if (!item?.uploadedImageUrl) return;
    setSketchError(null);
    setIsGeneratingSketch(true);

    const response = await closetService.generateItemSketch({
      uploadedImageUrl: item.uploadedImageUrl,
      title: fields.title,
      category: fields.category,
      lensShape: fields.lensShape,
      frameColor: fields.frameColor,
    });

    if (response.success && response.data) {
      setSketchJobId(response.data.jobId);
    } else {
      setSketchError(response.error?.message ?? 'Sketch generation is not available right now.');
      setIsGeneratingSketch(false);
    }
  }

  function clearSketchError() {
    setSketchError(null);
  }

  async function handleSave(fields: ClosetEditFields) {
    if (!item || !fields.title.trim()) return;
    setIsSaving(true);
    setError(null);
    const response = await closetService.updateItem({
      id: item.id,
      title: fields.title.trim(),
      brand: fields.brand.trim(),
      size: fields.size.trim(),
      category: fields.category.trim() || 'Clothing',
      silhouette: fields.silhouette,
      fitStatus: fields.fitStatus,
      subcategory: fields.subcategory.trim() || undefined,
      primaryColor: fields.primaryColor.trim() || undefined,
      colorFamily: fields.colorFamily,
      material: fields.material.trim() || undefined,
      formality: fields.formality,
      season: fields.season,
      weight: fields.weight,
      pattern: fields.pattern,
      notes: fields.notes.trim() || undefined,
      lensShape: fields.lensShape,
      frameColor: fields.frameColor,
    });
    setIsSaving(false);
    if (response.success && response.data) {
      setIsEditing(false);
      onSaved(response.data);
    } else {
      setError(response.error?.message ?? 'Failed to save changes.');
    }
  }

  function handleDelete() {
    if (!item) return;
    const toDelete = item;
    onDeleted(toDelete.id);
    performRemove({
      message: `${toDelete.title} removed from your closet.`,
      optimisticRemove: () => {}, // onDeleted above already did it
      commitDelete: () => closetService.deleteItem(toDelete.id),
      restore: () => onRestore(toDelete),
    });
  }

  return {
    isSaving,
    handleSave,
    handleDelete,
    isGeneratingSketch,
    sketchError,
    handleGenerateSketch,
    clearSketchError,
  };
}
