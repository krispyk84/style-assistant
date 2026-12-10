import type { ClosetItem } from '@/types/closet';
import { spacing } from '@/constants/theme';

// ── Craft Pass 08 — Adjustable Closet Density (WP3) ──────────────────────────
// The closet is an inventory, not a visual archive (ChatGPT advisory,
// adopted): 3 columns stays the default. 2 columns is the detailed
// editorial view; 4 columns is rapid scanning, offered only where the
// viewport and the user's text size permit it.

export type ClosetDensity = 2 | 3 | 4;

export const CLOSET_DENSITIES: readonly ClosetDensity[] = [2, 3, 4];

/** The default density — the established 3-column closet grid (DESIGN.md). */
export const DEFAULT_CLOSET_DENSITY: ClosetDensity = 3;

/** Kept for existing call sites that chunk at the default density. */
export const COLUMN_COUNT = DEFAULT_CLOSET_DENSITY;

// A row in the grid — up to `columnCount` items
export type ClosetRow = ClosetItem[];

export type ClosetSection = { title: string; data: ClosetRow[] };

export type CategoryEntry = { label: string; count: number };

export function isValidClosetDensity(value: unknown): value is ClosetDensity {
  return value === 2 || value === 3 || value === 4;
}

/** Coerce an untrusted persisted value back to a density; anything else → default. */
export function coerceClosetDensity(value: unknown): ClosetDensity {
  return isValidClosetDensity(value) ? value : DEFAULT_CLOSET_DENSITY;
}

export function chunkIntoRows(items: ClosetItem[], columnCount: number = COLUMN_COUNT): ClosetRow[] {
  const columns = Math.max(1, Math.floor(columnCount));
  const rows: ClosetRow[] = [];
  for (let i = 0; i < items.length; i += columns) {
    rows.push(items.slice(i, i + columns));
  }
  return rows;
}

/**
 * Cell width for a density: the screen width minus the outer gutters and
 * the (n-1) inner gutters, split evenly. The same arithmetic the Closet
 * used inline for the fixed 3-column grid, now a pure function so the
 * density math is testable without rendering.
 */
export function cellWidthForDensity(screenWidth: number, columnCount: number): number {
  return (screenWidth - spacing.lg * 2 - spacing.sm * (columnCount - 1)) / columnCount;
}

// ── 4-column gating ─────────────────────────────────────────────────────────
// 4 columns is rapid scanning: the tile is ~80pt wide on a 390pt phone, so
// it is offered only where the viewport is wide enough and the user's text
// size leaves the caption legible. 2 and 3 columns are always available.

export const MIN_WIDTH_FOR_COMPACT_DENSITY = 375;
export const MAX_FONT_SCALE_FOR_COMPACT_DENSITY = 1.3;

export type DensityConstraints = { width: number; fontScale: number };

export function isDensityAllowed(density: ClosetDensity, constraints: DensityConstraints): boolean {
  if (density !== 4) return true;
  return (
    constraints.width >= MIN_WIDTH_FOR_COMPACT_DENSITY &&
    constraints.fontScale <= MAX_FONT_SCALE_FOR_COMPACT_DENSITY
  );
}

/** The density that actually renders: the requested one, clamped to 3 when 4 is not permitted here. */
export function resolveEffectiveDensity(requested: ClosetDensity, constraints: DensityConstraints): ClosetDensity {
  return isDensityAllowed(requested, constraints) ? requested : DEFAULT_CLOSET_DENSITY;
}

// ── Row keys (P0 Closet crash fix, Corrective Pass Phase 2) ─────────────────
// `rowKeyExtractor` used to call `row.map((i) => i.id).join(',')` unguarded.
// When a density re-chunk shrinks the row count, viewability tokens
// measured under the old chunking can reach `getItem` indices that no
// longer exist, so VirtualizedList calls the keyExtractor with `undefined`
// (or a section-header token, which is not an array) — and Hermes throws
// `TypeError: undefined is not a function`, a fatal uncaught JS error
// outside React render (no error boundary can catch it). This helper is
// the single place that turns a row into a key: valid rows keep the exact
// historical format (joined item ids, so a sketch finishing never remounts
// the row), anything else gets a stable index-based fallback key and never
// throws.

export function rowKeyForIndex(row: unknown, index: number): string {
  if (Array.isArray(row) && row.length > 0) {
    const ids = row
      .filter((item): item is ClosetItem => Boolean(item) && typeof (item as ClosetItem).id === 'string')
      .map((item) => item.id);
    if (ids.length > 0) return ids.join(',');
  }
  return `row-${index}`;
}

// ── Scroll-position preservation ─────────────────────────────────────────────
// Changing density re-chunks the rows, so a raw scroll offset would land on
// a different garment. The view instead remembers the first visible garment
// and restores to it. These pure helpers locate that garment in the new
// chunking, for both list shapes the Closet renders (flat rows for
// Recent/filtered, sections for category-grouped).

export type GridPosition =
  | { kind: 'flat'; rowIndex: number }
  | { kind: 'section'; sectionIndex: number; rowIndex: number };

export function locateItemInRows(itemId: string, rows: ClosetRow[]): GridPosition | null {
  const rowIndex = rows.findIndex((row) => row.some((item) => item.id === itemId));
  return rowIndex < 0 ? null : { kind: 'flat', rowIndex };
}

export function locateItemInSections(itemId: string, sections: ClosetSection[]): GridPosition | null {
  for (let sectionIndex = 0; sectionIndex < sections.length; sectionIndex++) {
    const section = sections[sectionIndex]!;
    const rowIndex = section.data.findIndex((row) => row.some((item) => item.id === itemId));
    if (rowIndex >= 0) return { kind: 'section', sectionIndex, rowIndex };
  }
  return null;
}

/** Page index for a horizontally-paged tile strip: which page the strip has settled on. */
export function pageIndexForOffset(offsetX: number, pageWidth: number): number {
  if (pageWidth <= 0) return 0;
  return Math.round(offsetX / pageWidth);
}

export function groupByCategory(items: ClosetItem[]): Record<string, ClosetItem[]> {
  const groups: Record<string, ClosetItem[]> = {};
  for (const item of items) {
    const cat = item.category || 'Other';
    if (!groups[cat]) groups[cat] = [];
    groups[cat]!.push(item);
  }
  return groups;
}

export function buildCategories(items: ClosetItem[]): CategoryEntry[] {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const cat = item.category || 'Other';
    counts[cat] = (counts[cat] ?? 0) + 1;
  }
  return Object.entries(counts)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
