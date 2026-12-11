import { describe, expect, it } from 'vitest';

import { buildClosetOutfitSketchPrompt, type ClosetOutfitSketchItem } from '../closet-outfit-sketch.prompts';

function item(overrides: Partial<ClosetOutfitSketchItem> & Pick<ClosetOutfitSketchItem, 'title' | 'category'>): ClosetOutfitSketchItem {
  return { ...overrides };
}

// A real, on-device-reported bug: "Olive twist mongolian cashmere johnny
// collar polo sweater" (category Polo) — a real, already-photographed
// SHORT-sleeve closet item (confirmed by its own correctly-rendered
// single-item sketch) — rendered with LONG sleeves in the full-outfit
// sketch. Root cause: sleeve length has no structured field on ClosetItem,
// and the title's "sweater" (a strong long-sleeve prior) was never
// countered by any explicit instruction, since the only generic rule only
// fires when the title itself spells out "short sleeve"/"long sleeve".
describe('buildClosetOutfitSketchPrompt — sleeve length', () => {
  it('pins a Polo-category item to short sleeves when the title does not already say so', () => {
    const prompt = buildClosetOutfitSketchPrompt({
      outfitTitle: 'Olive & Grey Layers',
      items: [item({ title: 'Olive twist mongolian cashmere johnny collar polo sweater', category: 'Polo' })],
    });
    expect(prompt).toContain('SLEEVE LENGTH');
    expect(prompt).toContain('Olive twist mongolian cashmere johnny collar polo sweater has SHORT sleeves');
  });

  it('pins a Knitwear-category item to long sleeves when the title does not already say so', () => {
    const prompt = buildClosetOutfitSketchPrompt({
      outfitTitle: 'Look',
      items: [item({ title: 'Navy turtleneck', category: 'Knitwear' })],
    });
    expect(prompt).toContain('Navy turtleneck has LONG sleeves');
  });

  it('marks a Vest as sleeveless', () => {
    const prompt = buildClosetOutfitSketchPrompt({
      outfitTitle: 'Look',
      items: [item({ title: 'Charcoal wool vest', category: 'Vest' })],
    });
    expect(prompt).toContain('Charcoal wool vest is SLEEVELESS');
  });

  it('defers to an explicit "short sleeve"/"long sleeve" stated in the title instead of the category default', () => {
    const prompt = buildClosetOutfitSketchPrompt({
      outfitTitle: 'Look',
      items: [item({ title: 'Long sleeve polo shirt', category: 'Polo' })],
    });
    expect(prompt).not.toContain('Long sleeve polo shirt has SHORT sleeves');
  });

  it('omits the SLEEVE LENGTH block entirely when no item needs a default (e.g. only footwear/accessories)', () => {
    const prompt = buildClosetOutfitSketchPrompt({
      outfitTitle: 'Look',
      items: [item({ title: 'Black leather sneakers', category: 'Sneakers' })],
    });
    expect(prompt).not.toContain('SLEEVE LENGTH');
  });
});
