// Home carousel ↔ Immersive Outfit Viewer index mapping — Project Swiss
// Package 06 (#12 regression guard).
//
// #12 (a suspected off-by-one between the tapped carousel slide and the
// viewer's "Look N of M") was CLOSED as not a defect — a test-locator
// artifact. This module exists so that correct behaviour is pinned by a
// test rather than re-litigated: the viewer receives only slides with a
// ready illustration, so the viewer's index space and the carousel's slide
// index space are related by look id, never assumed equal. With every slide
// illustrated (the #12 scenario) the two are identical; a slide without an
// image (rendered with the placeholder photograph, not tappable) no longer
// shifts the mapping for the slides after it.
//
// Pure — no React Native — so the continuity contract is unit-tested.

export type CarouselSlideRef = { id: string; sketchImageUrl: string | null };

/** The slides the viewer can show, in carousel order — those with an illustration. */
export function viewerSlides<T extends CarouselSlideRef>(slides: readonly T[]): T[] {
  return slides.filter((slide) => Boolean(slide.sketchImageUrl));
}

/** The viewer's initialIndex for a tapped carousel slide (0 when the slide has no illustration — it is never tappable). */
export function viewerIndexForSlide(slides: readonly CarouselSlideRef[], slideId: string): number {
  return Math.max(0, viewerSlides(slides).findIndex((slide) => slide.id === slideId));
}

/** The carousel slide to select when the viewer reports it is now showing `viewerIndex` — null for an out-of-range index (leave the selection alone). */
export function carouselIndexForViewerIndex(slides: readonly CarouselSlideRef[], viewerIndex: number): number | null {
  const look = viewerSlides(slides)[viewerIndex];
  if (!look) return null;
  const index = slides.findIndex((slide) => slide.id === look.id);
  return index >= 0 ? index : null;
}
