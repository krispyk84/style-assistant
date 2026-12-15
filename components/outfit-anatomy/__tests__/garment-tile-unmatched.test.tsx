// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

// Project Swiss Package 04 (#19): an unmatched garment uses the canonical
// deterministic hierarchy (no photo -> monochrome category illustration),
// small accessories at a smaller share of the same canvas, with "No closet
// match" as its own caption. Rendering never calls any generation service.

function flattenStyle(style: unknown): Record<string, unknown> | undefined {
  if (!style) return undefined;
  if (Array.isArray(style)) return Object.assign({}, ...style.filter(Boolean));
  return style as Record<string, unknown>;
}

const illustrationState = vi.hoisted(() => ({ categories: [] as string[] }));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown; style?: unknown; testID?: string }) => (
    <div data-testid={props.testID} style={flattenStyle(props.style) as never}>{props.children as never}</div>
  ),
}));
vi.mock('expo-image', () => ({ Image: (props: { source?: { uri?: string } }) => <img data-testid="garment-photo" src={props.source?.uri} /> }));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <span>{props.children as never}</span> }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
// Project Rotation Package 5, Workstream A — GarmentTile now optionally
// renders a wearConfirmation toggle via AppIcon, which this test's
// restrictive react-native mock (View only) can't transform for real
// (react-native-svg's own source isn't transformable under this vitest
// setup — see DESIGN.md's Vesture Orbit section for the same constraint).
// None of this test's cases pass `wearConfirmation`, so the icon never
// renders here regardless — mocked only so the import itself doesn't fail.
vi.mock('@/components/ui/app-icon', () => ({
  AppIcon: (props: { name?: string }) => <svg data-testid={`app-icon-${props.name}`} />,
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({ theme: { colors: { card: '#F2F2F7', subtleSurface: '#FAFAFA', subtleText: '#8E8E93', brandAccent: '#C83B32' } } }),
}));
vi.mock('@/components/outfit-anatomy/GarmentCategoryIllustration', () => ({
  GarmentCategoryIllustration: (props: { category: string }) => {
    illustrationState.categories.push(props.category);
    return <svg data-testid={`illustration-${props.category}`} />;
  },
}));
// Any generation entry point being touched on render would fail loudly.
vi.mock('@/services/closet', () => ({
  closetService: new Proxy({}, { get: () => { throw new Error('generation service touched on render'); } }),
}));

const { GarmentTile } = await import('@/components/outfit-anatomy/GarmentTile');

afterEach(() => {
  cleanup();
  illustrationState.categories = [];
});

function piece(overrides: Record<string, unknown>) {
  return {
    id: 'p1', name: 'Brown leather belt', displayName: 'Brown leather belt', brand: null, imageUrl: null,
    illustrationKey: 'belt', isAnchor: false, isOwned: false, isDirectReference: false, matchTier: null,
    ...overrides,
  };
}

describe('GarmentTile — unmatched garment placeholder (#19)', () => {
  it('renders the belt’s own category illustration at the small-accessory share, captioned "No closet match"', () => {
    render(<GarmentTile piece={piece({}) as never} />);
    expect(screen.getByTestId('illustration-belt')).toBeTruthy();
    expect(screen.getByTestId('garment-tile-illustration').style.width).toBe('42%');
    expect(screen.getByText('No closet match')).toBeTruthy();
    expect(screen.queryByTestId('garment-photo')).toBeNull();
  });

  it('keeps garments at the established 56% share', () => {
    render(<GarmentTile piece={piece({ name: 'Grey trousers', displayName: 'Grey trousers', illustrationKey: 'trousers' }) as never} />);
    expect(screen.getByTestId('garment-tile-illustration').style.width).toBe('56%');
  });

  it('shows a real photo when one exists — no illustration, no generation', () => {
    render(<GarmentTile piece={piece({ imageUrl: 'file:///belt.jpg', isOwned: true }) as never} />);
    expect(screen.getByTestId('garment-photo')).toBeTruthy();
    expect(illustrationState.categories).toEqual([]);
  });
});
