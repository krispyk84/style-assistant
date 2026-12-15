// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

import type { ClosetItem } from '@/types/closet';

// ── Why this file exists ─────────────────────────────────────────────────────
// Corrective Pass Phase 2: (a) memory item — grid tiles must render the
// 400px thumbnail when one is stored, never the full-resolution file;
// (b) missing/corrupt garment image handling — a tile whose thumbnail (or
// full image) fails to load must fall back, then degrade to the placeholder
// icon, never throw and never sit blank. The expo-image mock captures every
// rendered source + onError so the fallback chain can be driven directly.

const capturedImages = vi.hoisted(() => ({ sources: [] as { uri?: string; onError?: () => void }[] }));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
  ScrollView: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('expo-image', () => ({
  Image: (props: { source?: { uri?: string }; onError?: () => void }) => {
    capturedImages.sources.push({ uri: props.source?.uri, onError: props.onError });
    return null;
  },
}));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <span>{props.children as never}</span> }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: (props: { name?: string }) => <span data-testid={`icon-${props.name ?? ''}`} /> }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: (e: unknown) => void; accessibilityLabel?: string }) => (
    <div role="button" aria-label={props.accessibilityLabel} onClick={(e) => props.onPress?.(e)}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => <span data-testid="orbit" /> }));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: () => null,
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#1C1C1E',
        border: '#E5E5EA',
        danger: '#FF3B30',
        inverseText: '#FFFFFF',
        mutedText: '#6E6E73',
        subtleText: '#8E8E93',
        surface: '#FFFFFF',
        text: '#1C1C1E',
        card: '#FFFFFF',
      },
    },
  }),
}));

const { ClosetGridRow } = await import('@/components/closet/ClosetGrid');

afterEach(() => {
  cleanup();
  capturedImages.sources = [];
});

function closetItem(overrides: Partial<ClosetItem> = {}): ClosetItem {
  return {
    id: 'item-1',
    title: 'Navy blazer',
    brand: 'Spier & Mackay',
    category: 'Blazer',
    uploadedImageUrl: 'file:///images/closet-item-upload/item-1.jpg',
    sketchImageUrl: 'file:///images/closet-item-sketch/item-1.jpg',
    sketchStatus: 'ready',
    savedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  } as ClosetItem;
}

function renderRow(row: ClosetItem[]) {
  render(
    <ClosetGridRow
      row={row}
      cellWidth={120}
      onPressItem={vi.fn()}
      onEditItem={vi.fn()}
      onPairItem={vi.fn()}
      isSelectMode={false}
      selectedItemIds={new Set()}
      onToggleSelect={vi.fn()}
    />,
  );
}

describe('ClosetGrid thumbnails (memory item)', () => {
  it('renders the thumbnail URLs, not the full-resolution files, for both tile pages', () => {
    renderRow([
      closetItem({
        sketchImageThumbnailUrl: 'file:///images/closet-item-sketch/item-1.thumb.jpg',
        uploadedImageThumbnailUrl: 'file:///images/closet-item-upload/item-1.thumb.jpg',
      }),
    ]);
    const uris = capturedImages.sources.map((s) => s.uri);
    expect(uris).toContain('file:///images/closet-item-sketch/item-1.thumb.jpg');
    expect(uris).toContain('file:///images/closet-item-upload/item-1.thumb.jpg');
    expect(uris).not.toContain('file:///images/closet-item-sketch/item-1.jpg');
    expect(uris).not.toContain('file:///images/closet-item-upload/item-1.jpg');
    expect(screen.getByText('Navy blazer')).toBeTruthy();
  });

  it('falls back to the full-resolution image when no thumbnail is stored', () => {
    renderRow([closetItem({ sketchImageThumbnailUrl: null, uploadedImageThumbnailUrl: null })]);
    const uris = capturedImages.sources.map((s) => s.uri);
    expect(uris).toContain('file:///images/closet-item-sketch/item-1.jpg');
    expect(uris).toContain('file:///images/closet-item-upload/item-1.jpg');
  });

  it('renders a single uploaded-only tile from its thumbnail', () => {
    renderRow([
      closetItem({
        sketchImageUrl: null,
        sketchImageThumbnailUrl: null,
        uploadedImageThumbnailUrl: 'file:///images/closet-item-upload/item-1.thumb.jpg',
      }),
    ]);
    expect(capturedImages.sources.map((s) => s.uri)).toEqual(['file:///images/closet-item-upload/item-1.thumb.jpg']);
  });
});

describe('ClosetGrid missing/corrupt image handling', () => {
  it('a corrupt thumbnail falls back to the full-resolution image, then to the placeholder', () => {
    const itemWithThumb = closetItem({
      sketchImageUrl: 'file:///images/closet-item-sketch/item-1.jpg',
      sketchImageThumbnailUrl: 'file:///images/closet-item-sketch/item-1.thumb.jpg',
      uploadedImageUrl: null,
    });
    renderRow([itemWithThumb]);
    // Single-image tile: starts on the thumbnail.
    expect(capturedImages.sources.map((s) => s.uri)).toEqual(['file:///images/closet-item-sketch/item-1.thumb.jpg']);
    const thumbImage = capturedImages.sources[0]!;
    // The thumbnail file is corrupt — the tile falls back to the full image.
    act(() => {
      thumbImage.onError?.();
    });
    const afterFallback = capturedImages.sources.map((s) => s.uri);
    expect(afterFallback).toContain('file:///images/closet-item-sketch/item-1.jpg');
    // The full image is corrupt too — the tile degrades to the placeholder icon.
    const fullImage = capturedImages.sources.find((s) => s.uri === 'file:///images/closet-item-sketch/item-1.jpg')!;
    act(() => {
      fullImage.onError?.();
    });
    expect(screen.getByTestId('icon-shirt')).toBeTruthy();
  });

  it('an item with no images at all renders the placeholder, never a blank throw', () => {
    renderRow([closetItem({ sketchImageUrl: null, uploadedImageUrl: null, sketchStatus: 'ready' })]);
    expect(capturedImages.sources).toHaveLength(0);
    expect(screen.getByTestId('icon-shirt')).toBeTruthy();
    expect(screen.getByText('Navy blazer')).toBeTruthy();
  });

  it('a pending-sketch item with no images yet renders the loading orbit', () => {
    renderRow([closetItem({ sketchImageUrl: null, uploadedImageUrl: null, sketchStatus: 'pending' })]);
    expect(screen.getByTestId('orbit')).toBeTruthy();
  });

  it('a non-array row renders nothing instead of throwing (the crash shape)', () => {
    expect(() => renderRow(undefined as unknown as ClosetItem[])).not.toThrow();
    expect(screen.queryByText('Navy blazer')).toBeNull();
  });
});

// ── Historical stale-thumbnail-after-regeneration fix (597f4f77, e59a6164) ──
// A regenerated sketch overwrites the same storage path in place, so the
// rendered uri must be cache-busted by the item's updatedAt — otherwise
// expo-image's uri-keyed cache keeps showing the pre-regeneration bitmap
// for a textually-unchanged uri even after a successful regeneration.
// Two local fixture images stand in for the pre- and post-regeneration
// sketch file at the SAME storage path; only updatedAt changes between them,
// mirroring a real in-place overwrite rather than a path rename.
describe('ClosetGrid cache-busting after sketch regeneration', () => {
  const FIXTURE_BEFORE = 'file:///images/closet-item-sketch/item-1.jpg';
  const FIXTURE_BEFORE_THUMB = 'file:///images/closet-item-sketch/item-1.thumb.jpg';

  it('cache-busts the thumbnail and full image by updatedAt, so a same-path regeneration is never shown stale', () => {
    const preRegen = closetItem({
      sketchImageUrl: FIXTURE_BEFORE,
      sketchImageThumbnailUrl: FIXTURE_BEFORE_THUMB,
      uploadedImageUrl: null,
      uploadedImageThumbnailUrl: null,
      updatedAt: '2026-12-10T00:00:00.000Z',
    });
    renderRow([preRegen]);
    const preRegenUris = capturedImages.sources.map((s) => s.uri);
    expect(preRegenUris).toEqual([`${FIXTURE_BEFORE_THUMB}?v=2026-12-10T00%3A00%3A00.000Z`]);
    cleanup();
    capturedImages.sources = [];

    // Mocked successful regeneration: the AI pipeline overwrites the exact
    // same storage path in place (same FIXTURE_BEFORE/_THUMB uri) and bumps
    // updatedAt — no real AI call, no path change, matching how the real
    // sketch-regeneration flow persists its result.
    const postRegen = closetItem({
      sketchImageUrl: FIXTURE_BEFORE,
      sketchImageThumbnailUrl: FIXTURE_BEFORE_THUMB,
      uploadedImageUrl: null,
      uploadedImageThumbnailUrl: null,
      updatedAt: '2026-12-14T00:00:00.000Z',
    });
    renderRow([postRegen]);
    const postRegenUris = capturedImages.sources.map((s) => s.uri);
    expect(postRegenUris).toEqual([`${FIXTURE_BEFORE_THUMB}?v=2026-12-14T00%3A00%3A00.000Z`]);

    // The rendered uri differs across the two renders purely because of the
    // cache-bust suffix, even though the underlying storage path never
    // changed — this is the exact mechanism that defeats the stale-cache bug.
    expect(postRegenUris[0]).not.toBe(preRegenUris[0]);
  });

  it('renders an unsuffixed uri when the item has no updatedAt yet (new item, nothing to bust)', () => {
    renderRow([
      closetItem({
        sketchImageUrl: FIXTURE_BEFORE,
        sketchImageThumbnailUrl: FIXTURE_BEFORE_THUMB,
        uploadedImageUrl: null,
        uploadedImageThumbnailUrl: null,
        updatedAt: undefined,
      }),
    ]);
    expect(capturedImages.sources.map((s) => s.uri)).toEqual([FIXTURE_BEFORE_THUMB]);
  });
});
