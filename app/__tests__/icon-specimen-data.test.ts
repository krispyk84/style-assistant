import { describe, expect, it, vi } from 'vitest';

// Same mocks as `components/ui/__tests__/app-icon-catalogue.test.tsx`:
// importing `app-icon` pulls in real react-native / react-native-svg,
// which this runner cannot parse unmocked.
vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => props.children as never,
}));
vi.mock('react-native-svg', () => {
  const Svg = (props: { children?: unknown }) => props.children as never;
  return { default: Svg, Svg, Circle: () => null, G: () => null, Path: () => null, Rect: () => null };
});

import { APP_ICON_NAMES } from '@/components/ui/app-icon';

import {
  ICON_SPECIMEN_SECTIONS,
  ICON_SPECIMEN_SOURCES,
  ICON_SPECIMEN_TUNED_WEIGHTS,
} from '@/app/icon-specimen-data';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// CP03B (Dec 8, 2026): the icon specimen sheet is the one place the whole
// migrated set can be visually reviewed, so it must show the whole set —
// a sheet that silently omits an icon defeats its purpose. These tests pin
// that the sheet's sections cover exactly the AppIcon catalogue (no icon
// missing, no stale name), that every name carries a source label, and that
// the tuned-weights section only references real catalogue names.

describe('Icon specimen data — CP03B coverage', () => {
  it('covers exactly the AppIcon catalogue, once each', () => {
    const covered = ICON_SPECIMEN_SECTIONS.flatMap((section) => section.names);
    expect([...covered].sort()).toEqual([...APP_ICON_NAMES].sort());
    expect(new Set(covered).size).toBe(covered.length);
  });

  it('labels every catalogue name with its source icon', () => {
    for (const name of APP_ICON_NAMES) {
      expect(ICON_SPECIMEN_SOURCES[name]).toBeTruthy();
    }
    expect(Object.keys(ICON_SPECIMEN_SOURCES).sort()).toEqual([...APP_ICON_NAMES].sort());
  });

  it('references only real catalogue names in the tuned-weights section', () => {
    for (const group of ICON_SPECIMEN_TUNED_WEIGHTS) {
      for (const name of group.names) {
        expect(APP_ICON_NAMES).toContain(name);
      }
      expect(group.strokeWidth).not.toBe(1.5);
    }
  });
});
