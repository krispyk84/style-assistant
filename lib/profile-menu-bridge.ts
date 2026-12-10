// A tiny open-request bridge, mirroring the existing homeReadiness/
// splashShrinkOverlay module-singleton pattern in this codebase. The
// profile/menu sheet (components/profile/profile-menu-sheet.tsx) is mounted
// once at the root tabs layout, but opened from Home's header button --
// a sibling screen, not a parent -- so there's no prop to pass a setter
// through. There is always exactly one subscriber (the root layout) and one
// caller (Home's header button), so a full pub/sub store is unnecessary.
let openHandler: (() => void) | null = null;

export function registerProfileMenuHandler(handler: () => void): () => void {
  openHandler = handler;
  return () => {
    if (openHandler === handler) openHandler = null;
  };
}

export function openProfileMenu(): void {
  openHandler?.();
}
