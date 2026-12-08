// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
/// CP03 (Phase 06): the icon set converges on Hugeicons Free (Stroke Rounded)
/// over time, but the wholesale Streamline → Hugeicons replacement is a
/// separate, dedicated migration (DESIGN.md "Iconography" — it is
/// mechanical-but-visually-risky and was not folded into this pass). This
/// test pins the catalogue the migration map covers, so a future addition
/// cannot silently grow the Streamline set: adding an `AppIconName` without
/// a Hugeicons equivalent in `docs/iconography-migration-map.md` breaks the
/// first assertion. The second assertion renders every name once, guarding
/// against a catalogue entry with no (or a broken) render function.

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

const { AppIcon, APP_ICON_NAMES } = await import('@/components/ui/app-icon');

// The audited catalogue at CP03 (Dec 8, 2026) — 62 names, 58 live, 4 dead
// (`briefcase`, `coffee`, `wind`, `nav-menu-vertical` have no call site;
// see the migration map). Sorted comparison: catalogue order in
// `app-icon.tsx` is the display order, not the audit order.
const AUDITED_NAMES = [
  'add', 'add-circle', 'apple', 'archive', 'arrow-left', 'arrow-right',
  'bookmark', 'bookmark-filled', 'briefcase', 'calendar', 'camera',
  'camera-flip', 'chat', 'check', 'check-circle', 'chevron-down',
  'chevron-left', 'chevron-right', 'chevron-up', 'circle', 'clock', 'close',
  'closet', 'clothes-pattern', 'cloud', 'cloud-rain', 'coffee', 'eye',
  'eye-off', 'google', 'heart', 'home', 'image', 'info', 'layers',
  'link', 'log-out', 'magic-wand', 'mic', 'more-horizontal',
  'nav-menu-vertical', 'partly-cloudy', 'pencil', 'person', 'refresh',
  'search', 'settings', 'shirt', 'snow', 'sparkles', 'star', 'suitcase',
  'sun', 'swap', 'tag', 'thumbs-down', 'thumbs-up', 'thunderstorm',
  'trash', 'upload', 'warning', 'wind',
].sort();

describe('AppIcon catalogue — CP03 pin', () => {
  it('matches the audited 62-name catalogue (add a Hugeicons equivalent to the migration map before adding a name)', () => {
    expect([...APP_ICON_NAMES].sort()).toEqual(AUDITED_NAMES);
  });

  it('renders an SVG for every catalogue name', () => {
    for (const name of APP_ICON_NAMES) {
      const { container, unmount } = render(<AppIcon name={name} size={20} />);
      expect(container.querySelector('svg')).not.toBeNull();
      unmount();
    }
  });
});
