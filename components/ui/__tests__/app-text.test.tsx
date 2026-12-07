import { describe, expect, it, vi } from 'vitest';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Pins the `caption` role added on the Phase 02B Outfit Details pilot
// (DESIGN.md's Typography section): dense grid captions at 11/14 in
// Switzer Regular — one step below `metadata` (12 Regular). `textRoleStyle`
// is pure, so the role table is asserted without rendering anything;
// `react-native` and the theme context are mocked only so the module loads
// under vitest's node environment.

vi.mock('react-native', () => ({ Text: () => null }));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: { colors: { text: '#000', mutedText: '#666', subtleText: '#888' } },
  }),
}));

import { fontFamilies } from '@/constants/theme';
import { textRoleStyle } from '@/components/ui/app-text';

describe('AppText — caption role (02B Outfit Details pilot)', () => {
  it('caption is 11/14 in Switzer Regular, with no weight or tracking override', () => {
    expect(textRoleStyle('caption')).toEqual({
      fontFamily: fontFamilies.regular,
      fontSize: 11,
      lineHeight: 14,
    });
  });

  it('caption sits one step below metadata', () => {
    const caption = textRoleStyle('caption');
    const metadata = textRoleStyle('metadata');
    expect(caption.fontSize).toBe(11);
    expect(metadata.fontSize).toBe(12);
    expect(caption.fontFamily).toBe(metadata.fontFamily);
  });
});
