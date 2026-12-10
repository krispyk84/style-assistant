import { describe, it, expect } from 'vitest';
import {
  normalizeExtension,
  extensionFromMimeType,
  buildImageStorageKey,
  buildThumbnailStorageKey,
  extractRelativeImageKey,
  normalizeStoredImagePath,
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

// D16: the profile headshot was persisted as an absolute file:// URI, which
// goes stale when Paths.document moves (reinstall/restore/container-path
// change) while the file itself still exists under the new root. Stored
// absolute URIs must reduce to their relative key at read/write time so
// old paths self-heal instead of silently resolving to nothing.
describe('extractRelativeImageKey', () => {
  it('extracts the relative key from a current-root absolute URI', () => {
    expect(extractRelativeImageKey('file:///var/mobile/Containers/Data/Application/AAA/Documents/images/haircut-headshot/abc.jpg')).toBe(
      'haircut-headshot/abc.jpg',
    );
  });

  it('extracts the relative key from a stale absolute URI under a different container path', () => {
    expect(extractRelativeImageKey('file:///var/mobile/Containers/Data/Application/OLD-UUID/Documents/images/tier-sketch/req-1.jpg')).toBe(
      'tier-sketch/req-1.jpg',
    );
  });

  it('returns null when the URI has no /images/ segment', () => {
    expect(extractRelativeImageKey('file:///var/mobile/tmp/picked-photo.jpg')).toBeNull();
  });

  it('returns null when /images/ is followed by an unknown category — never rewrites an unrelated URI', () => {
    expect(extractRelativeImageKey('file:///var/mobile/Library/Caches/images/random/photo.jpg')).toBeNull();
    expect(extractRelativeImageKey('file:///var/mobile/tmp/images/foo.jpg')).toBeNull();
  });

  it('finds a later /images/<category>/ segment when an earlier one is not a known category', () => {
    expect(extractRelativeImageKey('file:///images/elsewhere/images/closet-item-upload/x.jpg')).toBe('closet-item-upload/x.jpg');
  });
});

describe('normalizeStoredImagePath', () => {
  it('passes data: and https: URIs through unchanged', () => {
    expect(normalizeStoredImagePath('data:image/jpeg;base64,AAA')).toBe('data:image/jpeg;base64,AAA');
    expect(normalizeStoredImagePath('https://example.com/photo.jpg')).toBe('https://example.com/photo.jpg');
  });

  it('passes an already-relative key through unchanged', () => {
    expect(normalizeStoredImagePath('haircut-headshot/abc.jpg')).toBe('haircut-headshot/abc.jpg');
  });

  it('reduces an absolute file:// URI to its relative key', () => {
    expect(normalizeStoredImagePath('file:///var/mobile/Containers/Data/Application/AAA/Documents/images/haircut-headshot/abc.jpg')).toBe(
      'haircut-headshot/abc.jpg',
    );
  });

  it('passes an absolute URI with no images segment through unchanged', () => {
    expect(normalizeStoredImagePath('file:///var/mobile/tmp/picked-photo.jpg')).toBe('file:///var/mobile/tmp/picked-photo.jpg');
  });
});
