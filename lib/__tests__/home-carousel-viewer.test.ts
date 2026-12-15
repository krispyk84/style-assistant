import { describe, expect, it } from 'vitest';

import { carouselIndexForViewerIndex, viewerIndexForSlide, viewerSlides } from '../home-carousel-viewer';

// Project Swiss Package 06 — #12 regression guard (acceptance 5).
//
// #12 is CLOSED as not a defect (Round 3 Step 0: the suspected off-by-one
// was a test-locator artifact). This pins the correct behaviour so it
// stays correct: opening the fifth carousel image opens "Look 5 of 5", and
// closing returns with the fifth outfit still selected.
//
// The viewer's position label is `Look ${currentIndex + 1} of ${looks.length}`
// with currentIndex initialised from `initialIndex`
// (components/ui/immersive-outfit-viewer.tsx); Home's carousel index only
// changes on close through the viewer's onIndexChange, which HomeScreen
// maps back with carouselIndexForViewerIndex. Device verification of the
// exact-element tap remains a physical-device check.

const FIVE_SLIDES = [
  { id: 'stone-bomber', sketchImageUrl: 'file:///1.jpg' },
  { id: 'black-jeans-a', sketchImageUrl: 'file:///2.jpg' },
  { id: 'black-jeans-b', sketchImageUrl: 'file:///3.jpg' },
  { id: 'black-jeans-c', sketchImageUrl: 'file:///4.jpg' },
  { id: 'indigo-raw', sketchImageUrl: 'file:///5.jpg' },
];

function viewerLabel(initialIndex: number, lookCount: number) {
  return `Look ${initialIndex + 1} of ${lookCount}`;
}

describe('Home carousel → Immersive Viewer selection continuity (#12 regression)', () => {
  it('opening the fifth carousel image opens "Look 5 of 5"', () => {
    const initialIndex = viewerIndexForSlide(FIVE_SLIDES, 'indigo-raw');
    expect(initialIndex).toBe(4);
    expect(viewerLabel(initialIndex, viewerSlides(FIVE_SLIDES).length)).toBe('Look 5 of 5');
  });

  it('closing without swiping leaves the fifth outfit selected', () => {
    // Home's carousel state at tap time is slide 5; nothing in a no-swipe
    // session reports a new index, and if the viewer does report its
    // current index it maps straight back to the same slide.
    let carouselIndex = 4;
    const reported = carouselIndexForViewerIndex(FIVE_SLIDES, viewerIndexForSlide(FIVE_SLIDES, 'indigo-raw'));
    if (reported != null) carouselIndex = reported;
    expect(carouselIndex).toBe(4);
    expect(FIVE_SLIDES[carouselIndex]!.id).toBe('indigo-raw');
  });

  it('every slide round-trips to itself — no off-by-one anywhere in the carousel', () => {
    FIVE_SLIDES.forEach((slide, index) => {
      const viewerIndex = viewerIndexForSlide(FIVE_SLIDES, slide.id);
      expect(viewerIndex).toBe(index);
      expect(carouselIndexForViewerIndex(FIVE_SLIDES, viewerIndex)).toBe(index);
    });
  });

  it('a swipe inside the viewer selects that same outfit on Home after close', () => {
    expect(carouselIndexForViewerIndex(FIVE_SLIDES, 2)).toBe(2);
  });

  it('a slide without an illustration (not tappable) does not shift the mapping for the slides after it', () => {
    const slides = [FIVE_SLIDES[0]!, { id: 'no-image', sketchImageUrl: null }, ...FIVE_SLIDES.slice(1)];
    const initialIndex = viewerIndexForSlide(slides, 'indigo-raw');
    expect(viewerLabel(initialIndex, viewerSlides(slides).length)).toBe('Look 5 of 5');
    expect(carouselIndexForViewerIndex(slides, initialIndex)).toBe(5);
    expect(slides[5]!.id).toBe('indigo-raw');
  });

  it('an out-of-range viewer index leaves the selection alone', () => {
    expect(carouselIndexForViewerIndex(FIVE_SLIDES, 9)).toBeNull();
  });
});
