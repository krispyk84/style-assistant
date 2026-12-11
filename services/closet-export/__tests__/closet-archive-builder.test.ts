import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';

import { FRAGRANCE_CSV_COLUMNS, GARMENT_CSV_COLUMNS, WARDROBE_CSV_COLUMNS } from '@/domain/closet/closet-export-format';
import { buildClosetArchive, LARGE_EXPORT_WARNING_BYTES } from '../closet-archive-builder';
import type { ClosetItem } from '@/types/closet';
import type { UserFragrance } from '@/types/fragrance';

const textDecoder = new TextDecoder();

function garment(overrides: Partial<ClosetItem> & { id: string }): ClosetItem {
  return {
    title: 'Item',
    brand: '',
    size: '',
    category: 'Clothing',
    uploadedImageUrl: null,
    sketchImageUrl: null,
    sketchStatus: 'failed',
    savedAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

function userFragrance(overrides: Partial<UserFragrance> & { id: string }): UserFragrance {
  return {
    fragranceId: 'f-cat-1',
    fragrance: {
      id: 'f-cat-1',
      brand: 'Dior',
      name: 'Sauvage',
      concentration: 'Eau de Parfum',
      topNotes: ['Bergamot'],
      middleNotes: null,
      baseNotes: null,
      mainAccords: null,
      primaryVibe: 'FRESH_CLEAN',
      secondaryVibes: ['FRESH_CLEAN'],
      seasonality: null,
      dayNight: null,
      formality: null,
      profileSource: 'manual',
      profileConfidence: null,
    },
    originalImageUrl: null,
    bottleSketchUrl: null,
    bottleSketchStatus: 'not_started',
    isSignature: false,
    currentVolumeMl: null,
    userNotes: null,
    profileOverrides: null,
    createdAt: '2026-12-02T10:00:00.000Z',
    ...overrides,
  };
}

/** Collects the emitted chunks and returns the concatenated archive bytes. */
async function buildArchiveBytes(
  input: Omit<Parameters<typeof buildClosetArchive>[0], 'onChunk'>,
): Promise<{ bytes: Uint8Array; result: Awaited<ReturnType<typeof buildClosetArchive>> }> {
  const chunks: Uint8Array[] = [];
  let totalLength = 0;
  const result = await buildClosetArchive({
    ...input,
    onChunk: (chunk) => {
      chunks.push(chunk);
      totalLength += chunk.length;
    },
  });
  const bytes = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return { bytes, result };
}

/** Compression method (UInt16LE at +8) of every local file header — 0 means stored, i.e. level 0, no recompression. */
function localHeaderMethods(bytes: Uint8Array): number[] {
  const methods: number[] = [];
  const signature = [0x50, 0x4b, 0x03, 0x04];
  for (let i = 0; i + 10 <= bytes.length; i++) {
    if (signature.every((b, j) => bytes[i + j] === b)) {
      methods.push(bytes[i + 8] | (bytes[i + 9] << 8));
    }
  }
  return methods;
}

describe('buildClosetArchive', () => {
  const imageBytes = new Uint8Array([10, 20, 30, 40]);
  const sketchBytes = new Uint8Array([50, 60]);
  const fragranceImageBytes = new Uint8Array([70, 80, 90]);

  const garments = [
    garment({
      id: 'cm111111abcdef',
      title: 'Navy Wool Blazer',
      brand: 'Spier & Mackay',
      size: '48',
      category: 'Blazer',
      uploadedImageUrl: 'file:///images/closet-item-upload/cm111111abcdef.jpg',
      sketchImageUrl: 'file:///images/closet-item-sketch/cm111111abcdef.png',
      sketchStatus: 'ready',
    }),
    // Row with no local images at all — still exports.
    garment({ id: 'cm222222bcdefa', title: 'White Tee', brand: '', size: 'L', category: 'T-Shirt' }),
    // Row whose files are gone from disk — still exports, without crashing.
    garment({
      id: 'cm333333cdefab',
      title: 'Lost Photo Jacket',
      category: 'Jacket',
      uploadedImageUrl: 'file:///images/closet-item-upload/cm333333cdefab.jpg',
      sketchImageUrl: 'file:///images/closet-item-sketch/cm333333cdefab.png',
    }),
  ];
  const fragrances = [
    userFragrance({
      id: 'uf111111',
      originalImageUrl: 'file:///images/fragrance-upload/uf111111.jpg',
      bottleSketchStatus: 'not_started',
    }),
    // Fragrance whose photo is missing on disk.
    userFragrance({ id: 'uf222222', originalImageUrl: 'file:///images/fragrance-upload/uf222222.jpg' }),
  ];

  function makeReader() {
    const files = new Map<string, Uint8Array>([
      ['file:///images/closet-item-upload/cm111111abcdef.jpg', imageBytes],
      ['file:///images/closet-item-sketch/cm111111abcdef.png', sketchBytes],
      ['file:///images/fragrance-upload/uf111111.jpg', fragranceImageBytes],
    ]);
    let inFlight = 0;
    let maxInFlight = 0;
    const readOrder: string[] = [];
    return {
      readOrder,
      get maxInFlight() {
        return maxInFlight;
      },
      async readImageBytes(uri: string): Promise<Uint8Array | null> {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        readOrder.push(uri);
        await Promise.resolve();
        inFlight -= 1;
        if (uri.includes('cm333333')) throw new Error('file gone');
        return files.get(uri) ?? null;
      },
    };
  }

  it('builds a valid ZIP with the backend layout, manifest, and CSVs', async () => {
    const reader = makeReader();
    const { bytes, result } = await buildArchiveBytes({
      garments,
      fragrances,
      readImageBytes: reader.readImageBytes,
      exportedAt: '2026-12-08T20:00:00.000Z',
    });

    expect(result.garmentCount).toBe(3);
    expect(result.fragranceCount).toBe(2);
    expect(result.wardrobeCount).toBe(0);
    expect(result.totalSourceBytes).toBe(imageBytes.length + sketchBytes.length + fragranceImageBytes.length);
    expect(result.skippedImageCount).toBe(3);
    expect(result.sizeWarning).toBe(false);
    expect(result.totalZipBytes).toBe(bytes.length);

    const entries = unzipSync(bytes);
    expect(Object.keys(entries).sort()).toEqual(
      [
        'closet-export.json',
        'fragrances.csv',
        'garments.csv',
        'wardrobes.csv',
        'images/fragrances/dior-sauvage-111111.jpg',
        'images/garments/navy-wool-blazer-abcdef.jpg',
        'sketches/garments/navy-wool-blazer-abcdef.png',
      ].sort(),
    );

    // Round-tripped image bytes are identical to the source files.
    expect(entries['images/garments/navy-wool-blazer-abcdef.jpg']).toEqual(imageBytes);
    expect(entries['sketches/garments/navy-wool-blazer-abcdef.png']).toEqual(sketchBytes);
    expect(entries['images/fragrances/dior-sauvage-111111.jpg']).toEqual(fragranceImageBytes);

    const manifest = JSON.parse(textDecoder.decode(entries['closet-export.json']));
    expect(manifest.exportedAt).toBe('2026-12-08T20:00:00.000Z');
    expect(manifest.garmentCount).toBe(3);
    expect(manifest.fragranceCount).toBe(2);
    expect(manifest.wardrobeCount).toBe(0);
    expect(manifest.wardrobes).toEqual([]);
    expect(manifest.garments[0]).toMatchObject({
      id: 'cm111111abcdef',
      title: 'Navy Wool Blazer',
      hasOriginalImage: true,
      hasSketch: true,
      imageFile: 'images/garments/navy-wool-blazer-abcdef.jpg',
      sketchFile: 'sketches/garments/navy-wool-blazer-abcdef.png',
    });
    // Rows without local images export with false flags and null pointers.
    expect(manifest.garments[1]).toMatchObject({ hasOriginalImage: false, hasSketch: false, imageFile: null, sketchFile: null });
    expect(manifest.garments[2]).toMatchObject({ hasOriginalImage: false, hasSketch: false, imageFile: null, sketchFile: null });
    expect(manifest.fragrances[0]).toMatchObject({
      brand: 'Dior',
      name: 'Sauvage',
      hasOriginalImage: true,
      hasSketch: false,
      imageFile: 'images/fragrances/dior-sauvage-111111.jpg',
      sketchFile: null,
    });
    expect(manifest.fragrances[1]).toMatchObject({ hasOriginalImage: false, imageFile: null });

    const garmentsCsv = textDecoder.decode(entries['garments.csv']);
    expect(garmentsCsv.split('\n')[0]).toBe([...GARMENT_CSV_COLUMNS].join(','));
    expect(garmentsCsv.split('\n')).toHaveLength(4);
    const fragrancesCsv = textDecoder.decode(entries['fragrances.csv']);
    expect(fragrancesCsv.split('\n')[0]).toBe([...FRAGRANCE_CSV_COLUMNS].join(','));
    expect(fragrancesCsv.split('\n')).toHaveLength(3);
    const wardrobesCsv = textDecoder.decode(entries['wardrobes.csv']);
    expect(wardrobesCsv.split('\n')[0]).toBe([...WARDROBE_CSV_COLUMNS].join(','));
    expect(wardrobesCsv.split('\n')).toHaveLength(1);
  });

  it('records wardrobes in the manifest and wardrobes.csv (C01)', async () => {
    const reader = makeReader();
    const { bytes, result } = await buildArchiveBytes({
      garments,
      fragrances,
      wardrobes: [
        {
          id: 'wardrobe-business',
          name: 'Business wardrobe',
          description: 'Tailoring and office essentials',
          createdAt: '2026-12-09T10:00:00.000Z',
          memberItemIds: ['cm111111abcdef', 'cm222222bcdefa'],
        },
        {
          id: 'wardrobe-empty',
          name: 'Weekend wardrobe',
          description: null,
          createdAt: '2026-12-09T11:00:00.000Z',
          memberItemIds: [],
        },
      ],
      readImageBytes: reader.readImageBytes,
      exportedAt: '2026-12-08T20:00:00.000Z',
    });

    expect(result.wardrobeCount).toBe(2);
    const entries = unzipSync(bytes);
    expect(Object.keys(entries)).toContain('wardrobes.csv');
    const manifest = JSON.parse(textDecoder.decode(entries['closet-export.json']));
    expect(manifest.wardrobeCount).toBe(2);
    expect(manifest.wardrobes).toEqual([
      {
        id: 'wardrobe-business',
        name: 'Business wardrobe',
        description: 'Tailoring and office essentials',
        createdAt: '2026-12-09T10:00:00.000Z',
        memberItemIds: ['cm111111abcdef', 'cm222222bcdefa'],
        memberCount: 2,
      },
      {
        id: 'wardrobe-empty',
        name: 'Weekend wardrobe',
        description: null,
        createdAt: '2026-12-09T11:00:00.000Z',
        memberItemIds: [],
        memberCount: 0,
      },
    ]);
    const wardrobesCsv = textDecoder.decode(entries['wardrobes.csv']);
    expect(wardrobesCsv.split('\n')[0]).toBe([...WARDROBE_CSV_COLUMNS].join(','));
    expect(wardrobesCsv.split('\n')).toHaveLength(3);
    expect(wardrobesCsv.split('\n')[1]).toContain('Business wardrobe');
    expect(wardrobesCsv.split('\n')[1]).toContain('cm111111abcdef; cm222222bcdefa');
  });

  it('stores already-compressed images with level 0 (no recompression)', async () => {
    const reader = makeReader();
    const { bytes } = await buildArchiveBytes({
      garments,
      fragrances,
      readImageBytes: reader.readImageBytes,
    });
    const methods = localHeaderMethods(bytes);
    expect(methods.length).toBeGreaterThan(0);
    expect(methods.every((method) => method === 0)).toBe(true);
  });

  it('reads image files strictly one at a time, in order', async () => {
    const reader = makeReader();
    await buildArchiveBytes({ garments, fragrances, readImageBytes: reader.readImageBytes });
    expect(reader.maxInFlight).toBe(1);
    expect(reader.readOrder).toEqual([
      'file:///images/closet-item-upload/cm111111abcdef.jpg',
      'file:///images/closet-item-sketch/cm111111abcdef.png',
      'file:///images/closet-item-upload/cm333333cdefab.jpg',
      'file:///images/closet-item-sketch/cm333333cdefab.png',
      'file:///images/fragrance-upload/uf111111.jpg',
      'file:///images/fragrance-upload/uf222222.jpg',
    ]);
  });

  it('flags a large archive when source bytes exceed the injected threshold', async () => {
    const reader = makeReader();
    const { result } = await buildArchiveBytes({
      garments,
      fragrances,
      readImageBytes: reader.readImageBytes,
      sizeWarningBytes: 5,
    });
    expect(result.sizeWarning).toBe(true);
    expect(LARGE_EXPORT_WARNING_BYTES).toBe(200 * 1024 * 1024);
  });

  it('exports an empty closet as a valid ZIP with header-only CSVs', async () => {
    const { bytes, result } = await buildArchiveBytes({
      garments: [],
      fragrances: [],
      readImageBytes: async () => null,
      exportedAt: '2026-12-08T20:00:00.000Z',
    });
    expect(result.garmentCount).toBe(0);
    expect(result.fragranceCount).toBe(0);
    expect(result.wardrobeCount).toBe(0);
    const entries = unzipSync(bytes);
    expect(Object.keys(entries).sort()).toEqual(['closet-export.json', 'fragrances.csv', 'garments.csv', 'wardrobes.csv']);
    expect(JSON.parse(textDecoder.decode(entries['closet-export.json']))).toEqual({
      exportedAt: '2026-12-08T20:00:00.000Z',
      garmentCount: 0,
      fragranceCount: 0,
      wardrobeCount: 0,
      garments: [],
      fragrances: [],
      wardrobes: [],
    });
    expect(textDecoder.decode(entries['garments.csv'])).toBe([...GARMENT_CSV_COLUMNS].join(','));
  });

  it('skips non-local (non-file://) image URIs instead of fetching them', async () => {
    const seen: string[] = [];
    const { bytes } = await buildArchiveBytes({
      garments: [garment({ id: 'cm444444defabc', title: 'Remote', uploadedImageUrl: 'https://example.com/photo.jpg' })],
      fragrances: [],
      readImageBytes: async (uri) => {
        seen.push(uri);
        return new Uint8Array([1]);
      },
    });
    expect(seen).toEqual([]);
    const manifest = JSON.parse(textDecoder.decode(unzipSync(bytes)['closet-export.json']));
    expect(manifest.garments[0]).toMatchObject({ hasOriginalImage: false, imageFile: null });
  });
});
