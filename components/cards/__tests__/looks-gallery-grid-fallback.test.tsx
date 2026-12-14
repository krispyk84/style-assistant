// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

// Project Swiss Package 04, acceptance 8 (#58 — graded PRESERVE): a Looks
// tile whose saved illustration is missing keeps the existing "Sketch
// unavailable" fallback, word for word, and provenance stays a text
// segment in the metadata line — never a badge on the image (#57).

const panelState = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));

vi.mock('react-native', () => ({ View: (props: { children?: unknown }) => <div>{props.children as never}</div> }));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <span>{props.children as never}</span> }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('@/components/generated/GeneratedSketchPanel', () => ({ GeneratedSketchPanel: () => null }));
vi.mock('@/components/ui/remote-image-panel', () => ({
  SKETCH_ASPECT_RATIO: 2 / 3,
  RemoteImagePanel: (props: Record<string, unknown>) => {
    panelState.props.push(props);
    return props.uri ? null : (
      <div>
        <span>{props.fallbackTitle as string}</span>
        <span>{props.fallbackMessage as string}</span>
      </div>
    );
  },
}));
vi.mock('@/components/cards/looks-gallery-item-menu', () => ({ LooksGalleryItemMenu: () => null }));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: { mutedText: '#666', subtleSurface: '#FAFAFA' } } }) }));

const { LooksGalleryGrid } = await import('@/components/cards/looks-gallery-grid');

afterEach(() => {
  cleanup();
  panelState.props = [];
});

describe('LooksGalleryGrid — missing image fallback (#58 preserved)', () => {
  it('renders the existing "Sketch unavailable" fallback for a tile with no image', () => {
    render(
      <LooksGalleryGrid
        tiles={[{ id: 'a', title: 'Olive layers', metadata: 'Generated look · Casual', image: { kind: 'remote', uri: null }, onPress: vi.fn(), actions: [] }]}
      />,
    );
    expect(screen.getByText('Sketch unavailable')).toBeTruthy();
    expect(screen.getByText('The saved illustration could not be displayed.')).toBeTruthy();
    expect(panelState.props[0]).toMatchObject({ fallbackTitle: 'Sketch unavailable', resizeMode: 'contain' });
  });

  it('shows provenance only as text in the metadata line, not on the image', () => {
    render(
      <LooksGalleryGrid
        tiles={[{ id: 'a', title: 'Olive layers', metadata: 'Generated look · Casual', image: { kind: 'remote', uri: 'file:///s.jpg' }, onPress: vi.fn(), actions: [] }]}
      />,
    );
    expect(screen.getByText('Generated look · Casual')).toBeTruthy();
    // The image panel receives no provenance/badge prop of any kind.
    expect(Object.keys(panelState.props[0]!).some((key) => /badge|provenance/i.test(key))).toBe(false);
  });
});
