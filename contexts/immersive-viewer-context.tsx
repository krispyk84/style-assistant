import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

import { ImmersiveOutfitViewer, type ImmersiveViewerLook } from '@/components/ui/immersive-outfit-viewer';

// ── Global mount point for the Immersive Outfit Viewer ──────────────────────
//
// Mounted once at the root (app/_layout.tsx) rather than per-screen, since
// the viewer is reachable from screens both inside and outside the (app)
// tab group (Results, Tier Detail, Trip Results all live at the Stack
// root). Call sites never render <ImmersiveOutfitViewer> themselves --
// they call useImmersiveViewer().open({ looks, initialIndex }).

type OpenOptions = {
  looks: ImmersiveViewerLook[];
  initialIndex?: number;
  onIndexChange?: (index: number) => void;
  /**
   * Ids (matching `ImmersiveViewerLook.id`) that the CALLING screen already
   * presents in full — its own canonical Outfit Details rendering, right
   * there behind this modal (Results, Tier Detail, a Travel Planner day
   * card). Only screens that already show full outfit details pass this.
   * When the viewer's "Outfit details" action is used on one of these ids,
   * it simply dismisses the viewer rather than pushing a duplicate screen
   * on top of the one already showing it — see
   * ImmersiveOutfitViewer's own header comment for the full rule.
   */
  openedFromLookIds?: string[];
};

type ImmersiveViewerContextValue = {
  open: (options: OpenOptions) => void;
  /** Daily Cycle package — lets a global, non-modal-aware surface (the next-morning wear-confirmation reminder) defer itself while the viewer is already open, rather than stacking on top of it. */
  isOpen: boolean;
};

const ImmersiveViewerContext = createContext<ImmersiveViewerContextValue | null>(null);

export function ImmersiveViewerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ looks: ImmersiveViewerLook[]; initialIndex: number; openedFromLookIds?: string[] } | null>(null);
  const onIndexChangeRef = useRef<((index: number) => void) | undefined>(undefined);

  const open = useCallback((options: OpenOptions) => {
    if (!options.looks.length) return;
    onIndexChangeRef.current = options.onIndexChange;
    setState({ looks: options.looks, initialIndex: options.initialIndex ?? 0, openedFromLookIds: options.openedFromLookIds });
  }, []);

  const close = useCallback(() => setState(null), []);

  const value = useMemo(() => ({ open, isOpen: state !== null }), [open, state]);

  return (
    <ImmersiveViewerContext.Provider value={value}>
      {children}
      {state ? (
        <ImmersiveOutfitViewer
          looks={state.looks}
          initialIndex={state.initialIndex}
          openedFromLookIds={state.openedFromLookIds}
          onClose={close}
          onIndexChange={(index) => onIndexChangeRef.current?.(index)}
        />
      ) : null}
    </ImmersiveViewerContext.Provider>
  );
}

export function useImmersiveViewer() {
  const ctx = useContext(ImmersiveViewerContext);
  if (!ctx) throw new Error('useImmersiveViewer must be used within ImmersiveViewerProvider');
  return ctx;
}
