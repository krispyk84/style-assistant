import { describe, expect, it, vi } from 'vitest';

import { fontFamilies } from '@/constants/theme';

// app-text.tsx imports react-native (Text) and the theme context at module
// scope; neither is needed for `textRoleStyle`, which is pure data, so both
// are stubbed the way the other components/ui tests stub them.
vi.mock('react-native', () => ({
  Text: () => null,
}));
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: lightTheme }) };
});

const { textRoleStyle } = await import('@/components/ui/app-text');

// ── Why this file exists ─────────────────────────────────────────────────────
// The 02B Closet gallery pilot added the `caption` role (DESIGN.md's
// Typography section): one role, 11/14 Medium, for dense 2-3-column grid
// captions under a thumbnail -- the tile title, and its brand line in
// `tone="muted"`. This pins the role's numbers and the house rule that no
// role ever carries a `fontWeight` on top of its Switzer family (on RN
// 0.81.5 iOS a weight re-selects the face -- see docs/phase-02a-audit.md §5).

describe('textRoleStyle', () => {
  it('caption is 11/14 Medium with no tracking and no fontWeight', () => {
    const style = textRoleStyle('caption');
    expect(style.fontFamily).toBe(fontFamilies.medium);
    expect(style.fontSize).toBe(11);
    expect(style.lineHeight).toBe(14);
    expect(style).not.toHaveProperty('letterSpacing');
    expect(style).not.toHaveProperty('fontWeight');
  });

  it('quote is 14/20 Switzer Italic with no fontWeight', () => {
    const style = textRoleStyle('quote');
    expect(style.fontFamily).toBe(fontFamilies.italic);
    expect(style.fontSize).toBe(14);
    expect(style.lineHeight).toBe(20);
    expect(style).not.toHaveProperty('fontWeight');
    expect(style).not.toHaveProperty('fontStyle');
  });

  it('no role carries a fontWeight beside its Switzer family', () => {
    const variants = [
      'editorialDisplay',
      'pageTitle',
      'sectionHeading',
      'subheading',
      'itemTitle',
      'body',
      'secondaryBody',
      'metadata',
      'link',
      'label',
      'numeric',
      'caption',
      'quote',
      'eyebrow',
    ] as const;
    for (const variant of variants) {
      expect(textRoleStyle(variant)).not.toHaveProperty('fontWeight');
    }
  });

  it('caption sits one step below metadata in the role table', () => {
    // 11/14 keeps the ~1.27 size/line-height ratio of metadata (12/16)
    // and label (13/18); it is not a second, smaller role for the brand.
    expect(textRoleStyle('metadata').fontSize).toBe(12);
    expect(textRoleStyle('label').fontSize).toBe(13);
    expect(textRoleStyle('caption').fontSize).toBe(11);
  });
});
