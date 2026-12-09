// Shared closet-export archive format — the single source of truth for the
// ZIP layout produced by BOTH the backend
// (backend/src/modules/closet-export/closet-export.service.ts) and the
// on-device local-first export (services/closet-export/). The backend
// imports this module via @vesture/domain; the app imports it via @/domain.
// Keep this file dependency-free (no imports at all) so both sides can
// consume it, and keep every helper byte-identical to the backend's
// original implementation — the manifest JSON shape, the CSV columns, the
// slug filenames, and the field order of every row are part of the export
// format, not incidental. (Field order matters: JSON.stringify preserves
// insertion order, and the CSV header order is the column contract.)
//
// Entry layout inside the ZIP:
//   closet-export.json            manifest (exportedAt, counts, all rows)
//   garments.csv                  one row per garment (see GARMENT_CSV_COLUMNS)
//   fragrances.csv                one row per fragrance (see FRAGRANCE_CSV_COLUMNS)
//   images/garments/<slug>.<ext>  original photo per garment that has one
//   sketches/garments/<slug>.<ext> sketch per garment that has one
//   images/fragrances/<slug>.<ext>
//   sketches/fragrances/<slug>.<ext>
//
// Rows that have no local image export with hasOriginalImage: false (and
// hasSketch: false) and a null imageFile/sketchFile pointer — the row is
// still exported, never dropped, never an error.

export function slugify(title: string, id: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'item'}-${id.slice(-6)}`;
}

// ── CSV ────────────────────────────────────────────────────────────────────

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = Array.isArray(value) ? value.join('; ') : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: Record<string, unknown>[], columns: readonly string[]): string {
  const lines = [columns.join(',')];
  for (const row of rows) {
    lines.push(columns.map((col) => csvCell(row[col])).join(','));
  }
  return lines.join('\n');
}

export const GARMENT_CSV_COLUMNS = [
  'id', 'title', 'brand', 'size', 'category', 'subcategory', 'primaryColor', 'colorFamily',
  'material', 'formality', 'silhouette', 'season', 'weight', 'pattern', 'fitStatus',
  'lensShape', 'frameColor', 'notes', 'savedAt', 'hasOriginalImage', 'hasSketch',
] as const;

export const FRAGRANCE_CSV_COLUMNS = [
  'id', 'brand', 'name', 'concentration', 'primaryVibe', 'secondaryVibes', 'isSignature',
  'currentVolumeMl', 'userNotes', 'createdAt', 'hasOriginalImage', 'hasSketch',
] as const;

// ── Row inputs ─────────────────────────────────────────────────────────────
// Minimal structural shapes, deliberately NOT the frontend ClosetItem /
// UserFragrance types (this module must stay import-free so the backend
// can consume it): both the on-device rows (savedAt/createdAt already ISO
// strings) and the backend Prisma rows (pass savedAt/createdAt through
// .toISOString() first) satisfy these shapes.
//
// The fragrance note/accord/vibe fields are `unknown` on purpose: on-device
// they are typed arrays, in Prisma they are JsonValue — the export passes
// them through verbatim into the manifest (and secondaryVibes through
// csvCell, which joins arrays) and never interprets them.

export type ClosetExportGarmentInput = {
  id: string;
  title: string;
  brand: string;
  size: string;
  category: string;
  subcategory?: string | null;
  primaryColor?: string | null;
  colorFamily?: string | null;
  material?: string | null;
  formality?: string | null;
  silhouette?: string | null;
  season?: string | null;
  weight?: string | null;
  pattern?: string | null;
  fitStatus?: string | null;
  lensShape?: string | null;
  frameColor?: string | null;
  notes?: string | null;
  /** ISO-8601 string on both sides (backend: item.savedAt.toISOString()). */
  savedAt: string;
};

export type ClosetExportFragranceInput = {
  id: string;
  fragrance: {
    brand: string;
    name: string;
    concentration?: string | null;
    topNotes?: unknown;
    middleNotes?: unknown;
    baseNotes?: unknown;
    mainAccords?: unknown;
    primaryVibe?: string | null;
    secondaryVibes?: unknown;
  };
  isSignature: boolean;
  currentVolumeMl?: number | null;
  userNotes?: string | null;
  /** ISO-8601 string on both sides (backend: entry.createdAt.toISOString()). */
  createdAt: string;
};

// ── Rows + manifest ─────────────────────────────────────────────────────────
// Object-literal key order below is the manifest's serialized field order —
// keep it in sync with the backend's original row construction.

export type ClosetExportGarmentRow = ClosetExportGarmentInput & {
  hasOriginalImage: boolean;
  hasSketch: boolean;
  imageFile: string | null;
  sketchFile: string | null;
};

export type ClosetExportFragranceRow = {
  id: string;
  brand: string;
  name: string;
  concentration?: string | null;
  topNotes?: unknown;
  middleNotes?: unknown;
  baseNotes?: unknown;
  mainAccords?: unknown;
  primaryVibe?: string | null;
  secondaryVibes?: unknown;
  isSignature: boolean;
  currentVolumeMl?: number | null;
  userNotes?: string | null;
  createdAt: string;
  hasOriginalImage: boolean;
  hasSketch: boolean;
  imageFile: string | null;
  sketchFile: string | null;
};

export type ClosetExportManifest = {
  exportedAt: string;
  garmentCount: number;
  fragranceCount: number;
  garments: ClosetExportGarmentRow[];
  fragrances: ClosetExportFragranceRow[];
};

export function buildGarmentExportRow(
  item: ClosetExportGarmentInput,
  imageFile: string | null,
  sketchFile: string | null,
): ClosetExportGarmentRow {
  return {
    id: item.id,
    title: item.title,
    brand: item.brand,
    size: item.size,
    category: item.category,
    subcategory: item.subcategory,
    primaryColor: item.primaryColor,
    colorFamily: item.colorFamily,
    material: item.material,
    formality: item.formality,
    silhouette: item.silhouette,
    season: item.season,
    weight: item.weight,
    pattern: item.pattern,
    fitStatus: item.fitStatus,
    lensShape: item.lensShape,
    frameColor: item.frameColor,
    notes: item.notes,
    savedAt: item.savedAt,
    hasOriginalImage: Boolean(imageFile),
    hasSketch: Boolean(sketchFile),
    imageFile,
    sketchFile,
  };
}

export function buildFragranceExportRow(
  entry: ClosetExportFragranceInput,
  imageFile: string | null,
  sketchFile: string | null,
): ClosetExportFragranceRow {
  return {
    id: entry.id,
    brand: entry.fragrance.brand,
    name: entry.fragrance.name,
    concentration: entry.fragrance.concentration,
    topNotes: entry.fragrance.topNotes,
    middleNotes: entry.fragrance.middleNotes,
    baseNotes: entry.fragrance.baseNotes,
    mainAccords: entry.fragrance.mainAccords,
    primaryVibe: entry.fragrance.primaryVibe,
    secondaryVibes: entry.fragrance.secondaryVibes,
    isSignature: entry.isSignature,
    currentVolumeMl: entry.currentVolumeMl,
    userNotes: entry.userNotes,
    createdAt: entry.createdAt,
    hasOriginalImage: Boolean(imageFile),
    hasSketch: Boolean(sketchFile),
    imageFile,
    sketchFile,
  };
}

export function buildClosetExportManifest(
  exportedAt: string,
  garmentRows: ClosetExportGarmentRow[],
  fragranceRows: ClosetExportFragranceRow[],
): ClosetExportManifest {
  return {
    exportedAt,
    garmentCount: garmentRows.length,
    fragranceCount: fragranceRows.length,
    garments: garmentRows,
    fragrances: fragranceRows,
  };
}
