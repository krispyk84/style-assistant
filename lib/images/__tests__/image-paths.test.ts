import { describe, it, expect } from 'vitest';
import {
  normalizeExtension,
  extensionFromMimeType,
  buildImageStorageKey,
  buildThumbnailStorageKey,
} from '../image-paths';

describe('normalizeExtension', () => {
  it('lowercases and strips a leading dot', () => {
    expect(normalizeExtension('.JPG')).toBe('jpg');
    expect(normalizeExtension('PNG')).toBe('png');
  });

  it('falls back to jpg for empty, missing, or unsafe input', () => {
    expect(normalizeExtension(null)).toBe('jpg');
    expect(normalizeExtension(undefined)).toBe('jpg');
    expect(normalizeExtension('')).toBe('jpg');
    expect(normalizeExtension('jpg; charset=binary')).toBe('jpg');
    expect(normalizeExtension('../../etc/passwd')).toBe('jpg');
  });

  it('rejects anything longer than 5 characters', () => {
    expect(normalizeExtension('jpegxl')).toBe('jpg');
  });
});

describe('extensionFromMimeType', () => {
  it('extracts the subtype', () => {
    expect(extensionFromMimeType('image/png')).toBe('png');
    expect(extensionFromMimeType('image/jpeg')).toBe('jpeg');
  });

  it('falls back to jpg for a missing or malformed mime type', () => {
    expect(extensionFromMimeType(null)).toBe('jpg');
    expect(extensionFromMimeType('not-a-mime-type')).toBe('jpg');
  });
});

describe('buildImageStorageKey / buildThumbnailStorageKey', () => {
  it('namespaces by category so different tables never collide on id alone', () => {
    expect(buildImageStorageKey('closet-item-upload', 'abc123', 'jpg')).toBe('closet-item-upload/abc123.jpg');
    expect(buildImageStorageKey('tier-sketch', 'abc123', 'png')).toBe('tier-sketch/abc123.png');
  });

  it('thumbnail key sits alongside the original with a .thumb marker', () => {
    expect(buildThumbnailStorageKey('closet-item-upload', 'abc123', 'jpg')).toBe('closet-item-upload/abc123.thumb.jpg');
  });

  it('normalizes the extension the same way the original does', () => {
    expect(buildImageStorageKey('closet-item-sketch', 'xyz', '.PNG')).toBe('closet-item-sketch/xyz.png');
  });
});
