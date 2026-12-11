// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// CP03 (Phase 06) pinned the 62-name Streamline catalogue the migration map
// covered, so a future addition could not silently grow the Streamline set.
// CP03B (Dec 8, 2026) completed that migration: the catalogue was 58
// Hugeicons Free names (the 4 dead names — `briefcase`, `coffee`, `wind`,
// `nav-menu-vertical` — were verified unreferenced and deleted) plus the two
// permanent brand-mark exceptions (`apple`, `google`), which keep their
// Streamline paths in the legacy 14×14 viewBox. This test pins the current
// catalogue (a 59th name, `expand`, added afterward — see MIGRATED_NAMES
// below for the live count), the 24×24 @ 1.5 geometry, and the two
// exceptions — adding a name without a Hugeicons equivalent in
// `docs/iconography-migration-map.md` breaks the first assertion.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('react-native-svg', () => {
  const Svg = (props: { children?: unknown; width?: number; height?: number; viewBox?: string }) => (
    <svg width={props.width} height={props.height} viewBox={props.viewBox}>
      {props.children as never}
    </svg>
  );
  return {
    default: Svg,
    Svg,
    Circle: () => null,
    G: () => null,
    Path: () => null,
    Rect: () => null,
  };
});

const { AppIcon, APP_ICON_NAMES, LEGACY_14_VIEWBOX } = await import('@/components/ui/app-icon');

// The catalogue, as of the `expand` addition — all Hugeicons Free (Stroke
// Rounded) except `apple` / `google` (brand-mark exceptions, Streamline
// paths). Sorted comparison: catalogue order in `app-icon.tsx` is the
// display order, not the audit order.
const MIGRATED_NAMES = [
  'add', 'add-circle', 'apple', 'archive', 'arrow-left', 'arrow-right',
  'bookmark', 'bookmark-filled', 'calendar', 'camera',
  'camera-flip', 'chat', 'check', 'check-circle', 'chevron-down',
  'chevron-left', 'chevron-right', 'chevron-up', 'circle', 'clock', 'close',
  'closet', 'clothes-pattern', 'cloud', 'cloud-rain', 'expand', 'eye',
  'eye-off', 'google', 'heart', 'home', 'image', 'info', 'layers',
  'link', 'log-out', 'magic-wand', 'mic', 'more-horizontal',
  'partly-cloudy', 'pencil', 'person', 'refresh',
  'search', 'settings', 'shirt', 'snow', 'sparkles', 'star', 'suitcase',
  'sun', 'swap', 'tag', 'thumbs-down', 'thumbs-up', 'thunderstorm',
  'trash', 'upload', 'warning',
].sort();

// The four CP03 dead names, deleted at CP03B after verifying no call site
// renders them (`briefcase`/`coffee` survive only as garment-taxonomy and
// color words in `lib/`; `wind`/`nav-menu-vertical` have no reference
// anywhere). They must not come back as AppIcon names.
const DELETED_NAMES = ['briefcase', 'coffee', 'wind', 'nav-menu-vertical'];

describe('AppIcon catalogue — CP03B pin', () => {
  it('matches the current catalogue (add a Hugeicons equivalent to the migration map before adding a name)', () => {
    expect([...APP_ICON_NAMES].sort()).toEqual(MIGRATED_NAMES);
  });

  it('does not contain the four dead names deleted at CP03B', () => {
    for (const name of DELETED_NAMES) {
      expect(APP_ICON_NAMES).not.toContain(name);
    }
  });

  it('renders an SVG for every catalogue name', () => {
    for (const name of APP_ICON_NAMES) {
      const { container, unmount } = render(<AppIcon name={name} size={20} />);
      expect(container.querySelector('svg')).not.toBeNull();
      unmount();
    }
  });

  it('renders Hugeicons names in a 24×24 viewBox and only the brand-mark exceptions in 14×14', () => {
    // The legacy set is exactly the two brand marks — a third entry here
    // would mean a new Streamline path slipped into the migrated set.
    expect([...LEGACY_14_VIEWBOX].sort()).toEqual(['apple', 'google']);
    for (const name of APP_ICON_NAMES) {
      const { container, unmount } = render(<AppIcon name={name} size={20} />);
      const svg = container.querySelector('svg');
      expect(svg?.getAttribute('viewBox')).toBe(
        LEGACY_14_VIEWBOX.has(name as never) ? '0 0 14 14' : '0 0 24 24',
      );
      unmount();
    }
  });
});
