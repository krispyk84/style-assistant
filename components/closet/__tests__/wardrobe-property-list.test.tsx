// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
// The detail heading now carries the sentence-cased title and the
// brand · category metadata, so the read-only Essentials section must not
// repeat them. This pins the read-only branch: no Title / Brand / Category
// rows, a Subcategory row only when a subcategory exists, and the edit
// branch untouched (Title / Category / Subcategory / Brand all still
// present as inputs). The read-only branch is used only by Closet Item
// Detail's view mode (SaveToClosetForm passes setters, i.e. edit mode).

vi.mock('react-native', () => ({
  View: (props: { children?: unknown; style?: unknown }) => <div>{props.children as never}</div>,
  TextInput: (props: { value?: string; placeholder?: string; onChangeText?: (t: string) => void }) => (
    <input
      value={props.value ?? ''}
      placeholder={props.placeholder}
      onChange={(e) => props.onChangeText?.(e.target.value)}
    />
  ),
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <>{props.children}</>,
  textRoleStyle: () => ({ fontFamily: 'System', fontSize: 14 }),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void }) => (
    <button onClick={props.onPress}>{props.children as never}</button>
  ),
}));
vi.mock('@/components/ui/selection-sheet', () => ({ SelectionSheet: () => null }));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        border: '#E5E5EA',
        danger: '#FF3B30',
        mutedText: '#6E6E73',
        subtleText: '#8E8E93',
        text: '#1C1C1E',
      },
    },
  }),
}));
vi.mock('@/lib/outfit-color-swatch', () => ({ resolveOutfitColorHex: () => '#000000' }));

const { WardrobePropertyList } = await import('@/components/closet/wardrobe/WardrobePropertyList');

afterEach(cleanup);

const baseFields = {
  title: 'TUMI Alpha Bravo leather backpack',
  brand: 'TUMI',
  size: 'One size',
  category: 'Bags',
  subcategory: 'Backpack',
  primaryColor: 'Black',
  material: 'Leather',
  notes: '',
  colorFamily: undefined,
  silhouette: undefined,
  fitStatus: undefined,
  formality: undefined,
  weight: undefined,
  pattern: undefined,
  season: undefined,
  lensShape: undefined,
  frameColor: undefined,
};

const setters = {
  setTitle: vi.fn(),
  setBrand: vi.fn(),
  setSize: vi.fn(),
  setCategory: vi.fn(),
  setSubcategory: vi.fn(),
  setPrimaryColor: vi.fn(),
  setMaterial: vi.fn(),
  setNotes: vi.fn(),
  setColorFamily: vi.fn(),
  setSilhouette: vi.fn(),
  setFitStatus: vi.fn(),
  setFormality: vi.fn(),
  setWeight: vi.fn(),
  setPattern: vi.fn(),
  setSeason: vi.fn(),
  setLensShape: vi.fn(),
  setFrameColor: vi.fn(),
};

describe('WardrobePropertyList — read-only Essentials (Item Detail view mode)', () => {
  it('does not repeat the heading: no Title, Brand or Category rows', () => {
    render(<WardrobePropertyList fields={baseFields} />);

    expect(screen.queryByText('Title')).toBeNull();
    expect(screen.queryByText('Brand')).toBeNull();
    expect(screen.queryByText('Category')).toBeNull();
    // …and the values those rows used to carry are gone too.
    expect(screen.queryByText('TUMI Alpha Bravo leather backpack')).toBeNull();
    expect(screen.queryByText('TUMI')).toBeNull();
    expect(screen.queryByText('Bags')).toBeNull();
  });

  it('keeps the Subcategory row — the only surface for it in read-only view', () => {
    render(<WardrobePropertyList fields={baseFields} />);

    expect(screen.getByText('Subcategory')).toBeTruthy();
    expect(screen.getByText('Backpack')).toBeTruthy();
  });

  it('omits the Subcategory row when there is no subcategory', () => {
    render(<WardrobePropertyList fields={{ ...baseFields, subcategory: '' }} />);

    expect(screen.queryByText('Subcategory')).toBeNull();
  });

  it('keeps Size, Color and Material rows when they carry information', () => {
    render(<WardrobePropertyList fields={{ ...baseFields, size: '15 in' }} />);

    expect(screen.getByText('Size')).toBeTruthy();
    expect(screen.getByText('15 in')).toBeTruthy();
    expect(screen.getByText('Color')).toBeTruthy();
    expect(screen.getByText('Black')).toBeTruthy();
    expect(screen.getByText('Material')).toBeTruthy();
    expect(screen.getByText('Leather')).toBeTruthy();
  });
});

describe('WardrobePropertyList — edit mode keeps every field as an input', () => {
  it('still has Title, Category, Subcategory and Brand inputs', () => {
    render(<WardrobePropertyList fields={baseFields} setters={setters} />);

    expect(screen.getByText('Title')).toBeTruthy();
    expect(screen.getByPlaceholderText('e.g. Navy slim trousers')).toBeTruthy();
    expect(screen.getByText('Category')).toBeTruthy();
    expect(screen.getByText('Subcategory')).toBeTruthy();
    expect(screen.getByText('Brand')).toBeTruthy();
  });
});

// ── Project Swiss Package 05 — #41 read-only presentation ───────────────────
// Within the existing layout and property rows (DNT-R4): missing optional
// values render no row (never a bare "—"); "One Size" is hidden where size
// means nothing for the category (a duffel); Color and Color family merge
// ONLY when they say exactly the same thing; "Texture" reads "Textured".
// Edit mode keeps every row as an input.
describe('WardrobePropertyList — #41 read-only presentation', () => {
  it('omits a missing Material instead of showing a bare dash', () => {
    render(<WardrobePropertyList fields={{ ...baseFields, material: '' }} />);
    expect(screen.queryByText('Material')).toBeNull();
    expect(screen.queryByText('—')).toBeNull();
  });

  it('hides "One size" on a bag, where size carries no information', () => {
    render(<WardrobePropertyList fields={{ ...baseFields, category: 'Bag', subcategory: 'Duffel', size: 'One Size' }} />);
    expect(screen.queryByText('Size')).toBeNull();
    expect(screen.queryByText('One Size')).toBeNull();
  });

  it('keeps "One size" on a garment with personal fit — there it is real', () => {
    render(<WardrobePropertyList fields={{ ...baseFields, category: 'Sweater', subcategory: 'Crewneck', size: 'One size' }} />);
    expect(screen.getByText('Size')).toBeTruthy();
    expect(screen.getByText('One size')).toBeTruthy();
  });

  it('merges Color into the Color family swatch only when they are identical', () => {
    render(<WardrobePropertyList fields={{ ...baseFields, primaryColor: 'Navy', colorFamily: 'navy' }} />);
    // One remaining row, simply "Color", with the family label.
    expect(screen.getAllByText('Color')).toHaveLength(1);
    expect(screen.queryByText('Color family')).toBeNull();
    expect(screen.getByText('Navy')).toBeTruthy();
  });

  it('keeps both when the free-text colour is more specific than the family', () => {
    render(<WardrobePropertyList fields={{ ...baseFields, primaryColor: 'Midnight navy', colorFamily: 'navy' }} />);
    expect(screen.getByText('Color')).toBeTruthy();
    expect(screen.getByText('Midnight navy')).toBeTruthy();
    expect(screen.getByText('Color family')).toBeTruthy();
  });

  it('displays the stored pattern "Texture" as "Textured"', () => {
    render(<WardrobePropertyList fields={{ ...baseFields, category: 'Blazer', subcategory: 'Sport coat', pattern: 'Texture' }} />);
    expect(screen.getByText('Pattern')).toBeTruthy();
    expect(screen.getByText('Textured')).toBeTruthy();
    expect(screen.queryByText('Texture')).toBeNull();
  });

  it('a record with no Essentials values renders no empty Essentials heading', () => {
    render(<WardrobePropertyList fields={{ ...baseFields, subcategory: '', size: '', primaryColor: '', material: '', formality: 'Business' }} />);
    expect(screen.queryByText('Essentials')).toBeNull();
    expect(screen.getByText('Styling details')).toBeTruthy();
  });

  it('edit mode is unaffected: every Essentials input stays, including Size and Material', () => {
    render(<WardrobePropertyList fields={{ ...baseFields, size: 'One Size', material: '', primaryColor: 'Navy', colorFamily: 'navy' }} setters={setters} />);
    expect(screen.getByText('Size')).toBeTruthy();
    expect(screen.getByText('Material')).toBeTruthy();
    expect(screen.getByText('Primary color')).toBeTruthy();
    expect(screen.getByText('Color family')).toBeTruthy();
  });

  it('keeps the "Essentials" section name (the "The details." rename was evaluated and not applied)', () => {
    render(<WardrobePropertyList fields={baseFields} />);
    expect(screen.getByText('Essentials')).toBeTruthy();
    expect(screen.queryByText('The details.')).toBeNull();
  });
});
