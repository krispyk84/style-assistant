import { describe, expect, it } from 'vitest';

import {
  slugify,
  csvCell,
  toCsv,
  GARMENT_CSV_COLUMNS,
  FRAGRANCE_CSV_COLUMNS,
  buildGarmentExportRow,
  buildFragranceExportRow,
  buildClosetExportManifest,
} from '../closet-export-format';

// These pins are the byte-format contract shared with the backend
// (backend/src/modules/closet-export/closet-export.service.ts imports the
// same module): slug filenames, CSV columns, manifest shape, and the
// serialized field order of every row. If any of these change, the local
// ZIP and the cloud ZIP stop being interchangeable.

describe('slugify', () => {
  it('lowercases, hyphenates, and appends the last 6 id chars', () => {
    expect(slugify('Navy Wool Blazer', 'abc123456789')).toBe('navy-wool-blazer-456789');
  });

  it('falls back to "item" for a title with no alphanumeric characters', () => {
    expect(slugify('!!!', 'id-000001')).toBe('item-000001');
  });

  it('truncates the base to 60 characters', () => {
    expect(slugify('A'.repeat(70), '1234567890')).toBe(`${'a'.repeat(60)}-567890`);
  });

  it('strips leading/trailing separators and non-ASCII letters', () => {
    expect(slugify('  Café au lait — Dress! ', 'zz998877')).toBe('caf-au-lait-dress-998877');
  });
});

describe('csvCell / toCsv', () => {
  it('renders null/undefined as empty', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });

  it('joins arrays with "; "', () => {
    expect(csvCell(['Woody', 'Fresh'])).toBe('Woody; Fresh');
  });

  it('quotes cells containing commas, quotes, or newlines and doubles inner quotes', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('stringifies booleans and numbers', () => {
    expect(csvCell(true)).toBe('true');
    expect(csvCell(42)).toBe('42');
  });

  it('joins header + rows with newlines and no trailing newline', () => {
    expect(
      toCsv(
        [
          { id: '1', title: 'A, B' },
          { id: '2', title: null },
        ],
        ['id', 'title'],
      ),
    ).toBe('id,title\n1,"A, B"\n2,');
  });
});

describe('CSV column contracts (must match the backend exactly)', () => {
  it('garment columns', () => {
    expect([...GARMENT_CSV_COLUMNS]).toEqual([
      'id', 'title', 'brand', 'size', 'category', 'subcategory', 'primaryColor', 'colorFamily',
      'material', 'formality', 'silhouette', 'season', 'weight', 'pattern', 'fitStatus',
      'lensShape', 'frameColor', 'notes', 'savedAt', 'hasOriginalImage', 'hasSketch',
    ]);
  });

  it('fragrance columns', () => {
    expect([...FRAGRANCE_CSV_COLUMNS]).toEqual([
      'id', 'brand', 'name', 'concentration', 'primaryVibe', 'secondaryVibes', 'isSignature',
      'currentVolumeMl', 'userNotes', 'createdAt', 'hasOriginalImage', 'hasSketch',
    ]);
  });
});

describe('buildGarmentExportRow', () => {
  const garment = {
    id: 'cm1234567890abcdef',
    title: 'Navy Wool Blazer',
    brand: 'Spier & Mackay',
    size: '48',
    category: 'Blazer',
    subcategory: null,
    primaryColor: 'Navy',
    colorFamily: 'navy',
    material: 'Wool',
    formality: 'Smart Casual',
    silhouette: 'straight',
    season: 'All Season',
    weight: 'Midweight',
    pattern: 'Solid',
    fitStatus: 'fits-well',
    lensShape: null,
    frameColor: null,
    notes: 'Go-to blazer',
    savedAt: '2026-11-02T09:30:00.000Z',
  };

  it('keeps the backend field order and sets the image pointers/flags', () => {
    const row = buildGarmentExportRow(garment, 'images/garments/navy-wool-blazer-abcdef.jpg', null);
    expect(Object.keys(row)).toEqual([
      'id', 'title', 'brand', 'size', 'category', 'subcategory', 'primaryColor', 'colorFamily',
      'material', 'formality', 'silhouette', 'season', 'weight', 'pattern', 'fitStatus',
      'lensShape', 'frameColor', 'notes', 'savedAt', 'hasOriginalImage', 'hasSketch',
      'imageFile', 'sketchFile',
    ]);
    expect(row.hasOriginalImage).toBe(true);
    expect(row.hasSketch).toBe(false);
    expect(row.imageFile).toBe('images/garments/navy-wool-blazer-abcdef.jpg');
    expect(row.sketchFile).toBeNull();
  });

  it('marks a row without images as hasOriginalImage/hasSketch false', () => {
    const row = buildGarmentExportRow(garment, null, null);
    expect(row.hasOriginalImage).toBe(false);
    expect(row.hasSketch).toBe(false);
  });
});

describe('buildFragranceExportRow', () => {
  it('flattens the nested fragrance and passes notes/accords through verbatim', () => {
    const row = buildFragranceExportRow(
      {
        id: 'uf123456',
        fragrance: {
          brand: 'Dior',
          name: 'Sauvage',
          concentration: 'Eau de Parfum',
          topNotes: ['Bergamot'],
          middleNotes: ['Lavender'],
          baseNotes: ['Ambroxan'],
          mainAccords: [{ name: 'Fresh', weight: 0.8 }],
          primaryVibe: 'FRESH_CLEAN',
          secondaryVibes: ['FRESH_CLEAN', 'AROMATIC_SPORTY'],
        },
        isSignature: true,
        currentVolumeMl: 50,
        userNotes: 'Evening, "go-to"',
        createdAt: '2026-11-03T08:00:00.000Z',
      },
      'images/fragrances/dior-sauvage-123456.jpg',
      null,
    );
    expect(Object.keys(row)).toEqual([
      'id', 'brand', 'name', 'concentration', 'topNotes', 'middleNotes', 'baseNotes', 'mainAccords',
      'primaryVibe', 'secondaryVibes', 'isSignature', 'currentVolumeMl', 'userNotes', 'createdAt',
      'hasOriginalImage', 'hasSketch', 'imageFile', 'sketchFile',
    ]);
    expect(row.brand).toBe('Dior');
    expect(row.topNotes).toEqual(['Bergamot']);
    expect(row.hasOriginalImage).toBe(true);
    // The CSV renders the array and the quoted note exactly like the backend.
    expect(toCsv([row], FRAGRANCE_CSV_COLUMNS).split('\n')[1]).toContain('FRESH_CLEAN; AROMATIC_SPORTY');
    expect(toCsv([row], FRAGRANCE_CSV_COLUMNS).split('\n')[1]).toContain('"Evening, ""go-to"""');
  });
});

describe('buildClosetExportManifest', () => {
  it('serializes byte-identically to the backend manifest for a fixed fixture', () => {
    const manifest = buildClosetExportManifest(
      '2026-12-08T20:00:00.000Z',
      [
        buildGarmentExportRow(
          {
            id: 'g1',
            title: 'White Tee',
            brand: '',
            size: 'L',
            category: 'T-Shirt',
            subcategory: null,
            primaryColor: 'White',
            colorFamily: 'white',
            material: null,
            formality: null,
            silhouette: null,
            season: null,
            weight: null,
            pattern: null,
            fitStatus: null,
            lensShape: null,
            frameColor: null,
            notes: null,
            savedAt: '2026-12-01T10:00:00.000Z',
          },
          'images/garments/white-tee-g1.jpg',
          null,
        ),
      ],
      [],
    );
    expect(JSON.stringify(manifest, null, 2)).toBe(`{
  "exportedAt": "2026-12-08T20:00:00.000Z",
  "garmentCount": 1,
  "fragranceCount": 0,
  "wardrobeCount": 0,
  "garments": [
    {
      "id": "g1",
      "title": "White Tee",
      "brand": "",
      "size": "L",
      "category": "T-Shirt",
      "subcategory": null,
      "primaryColor": "White",
      "colorFamily": "white",
      "material": null,
      "formality": null,
      "silhouette": null,
      "season": null,
      "weight": null,
      "pattern": null,
      "fitStatus": null,
      "lensShape": null,
      "frameColor": null,
      "notes": null,
      "savedAt": "2026-12-01T10:00:00.000Z",
      "hasOriginalImage": true,
      "hasSketch": false,
      "imageFile": "images/garments/white-tee-g1.jpg",
      "sketchFile": null
    }
  ],
  "fragrances": [],
  "wardrobes": []
}`);
  });
});
