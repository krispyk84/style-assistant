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
};

type ImmersiveViewerContextValue = {
  open: (options: OpenOptions) => void;
};

const ImmersiveViewerContext = createContext<ImmersiveViewerContextValue | null>(null);

export function ImmersiveViewerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ looks: ImmersiveViewerLook[]; initialIndex: number } | null>(null);
  const onIndexChangeRef = useRef<((index: number) => void) | undefined>(undefined);

  const open = useCallback((options: OpenOptions) => {
    if (!options.looks.length) return;
    onIndexChangeRef.current = options.onIndexChange;
    setState({ looks: options.looks, initialIndex: options.initialIndex ?? 0 });
  }, []);

  const close = useCallback(() => setState(null), []);

  const value = useMemo(() => ({ open }), [open]);

  return (
    <ImmersiveViewerContext.Provider value={value}>
      {children}
      {state ? (
        <ImmersiveOutfitViewer
          looks={state.looks}
          initialIndex={state.initialIndex}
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
