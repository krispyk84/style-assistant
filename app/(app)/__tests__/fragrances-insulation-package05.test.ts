import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Project Swiss Package 05 refined the Closet's Clothing surfaces. The
// Fragrances tab is a separate render branch of the same screen and its
// behaviour must not change. This static check walks Fragrances' real
// import graph (from FragranceClosetSection) and pins which Package 05
// modules it can reach at all:
//   - none of the Clothing-only surfaces (ClosetScreenView, ClosetGrid,
//     CategoryFilterModal, ClosetToolsMenu, ClosetItemSheetView, the
//     wardrobe sheets, closet-search, brand/category display helpers);
//   - only WardrobePropertyList / wardrobe-field-groups / types/closet,
//     and those only via the garment Add form, which always renders the
//     property list EDITABLE — every #41 change is read-only-view only.

const ROOT = join(__dirname, '..', '..', '..');

function resolve(spec: string, from: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = join(ROOT, spec.slice(2));
  else if (spec.startsWith('.')) base = normalize(join(dirname(from), spec));
  else return null;
  for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
    const p = base + ext;
    if (existsSync(p) && /\.tsx?$/.test(p)) return p;
  }
  return null;
}

const IMPORT = /(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/gs;

function importGraph(entry: string): Set<string> {
  const seen = new Set<string>();
  const stack = [join(ROOT, entry)];
  while (stack.length) {
    const file = stack.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const m of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      const r = resolve(m[1] ?? m[2] ?? m[3], file);
      if (r) stack.push(r);
    }
  }
  return new Set([...seen].map((f) => relative(ROOT, f)));
}

const CLOTHING_ONLY_PACKAGE05_MODULES = [
  'app/(app)/ClosetScreenView.tsx',
  'components/closet/ClosetGrid.tsx',
  'components/closet/CategoryFilterModal.tsx',
  'components/closet/ClosetToolsMenu.tsx',
  'components/closet/ClosetItemSheetView.tsx',
  'components/closet/ItemWardrobesSheet.tsx',
  'components/closet/WardrobeManagerSheet.tsx',
  'components/closet/WardrobePickerSheet.tsx',
  'lib/closet-search.ts',
  'lib/brand-display.ts',
  'lib/category-display.ts',
  'lib/closet-caption.ts',
  'lib/look-route.ts',
];

const SHARED_PACKAGE05_MODULES = [
  'components/closet/wardrobe/WardrobePropertyList.tsx',
  'components/closet/wardrobe/wardrobe-field-groups.ts',
  'types/closet.ts',
];

describe('Fragrances insulation from Package 05', () => {
  const graph = importGraph('app/(app)/FragranceClosetSection.tsx');

  it('reaches none of the Clothing-only Package 05 modules', () => {
    for (const mod of CLOTHING_ONLY_PACKAGE05_MODULES) expect(graph.has(mod), mod).toBe(false);
  });

  it('reaches the shared property list only through the garment Add form, never a fragrance module', () => {
    const importers = [...graph].filter((f) => {
      const src = readFileSync(join(ROOT, f), 'utf8');
      return /wardrobe\/WardrobePropertyList['"]/.test(src);
    });
    expect(importers).toEqual(['components/closet/SaveToClosetForm.tsx']);
    const fragranceModules = [...graph].filter((f) => f.includes('/fragrance/') || /Fragrance/.test(f));
    expect(fragranceModules.length).toBeGreaterThan(0);
    for (const f of fragranceModules) {
      const src = readFileSync(join(ROOT, f), 'utf8');
      for (const mod of SHARED_PACKAGE05_MODULES) {
        expect(src.includes(mod.replace(/\.tsx?$/, '')), `${f} imports ${mod}`).toBe(false);
      }
    }
  });

  it('the garment Add form always renders the property list editable (setters passed), so read-only #41 rules never apply there', () => {
    const form = readFileSync(join(ROOT, 'components/closet/SaveToClosetForm.tsx'), 'utf8');
    const usages = [...form.matchAll(/<WardrobePropertyList[\s\S]*?\/>/g)].map((m) => m[0]);
    expect(usages.length).toBeGreaterThan(0);
    for (const u of usages) expect(u).toMatch(/setters=\{/);
  });

  it('the Fragrances tab opens the Add flow as a fragrance (SaveFragranceForm), not the garment form', () => {
    const section = readFileSync(join(ROOT, 'app/(app)/FragranceClosetSection.tsx'), 'utf8');
    expect(section).toMatch(/initialItemKind="fragrance"/);
  });
});
