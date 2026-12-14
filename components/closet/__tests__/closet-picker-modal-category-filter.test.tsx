// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { ClosetItem } from '@/types/closet';

// Project Swiss Package 03 / finding #54 (extends #24). The closet picker's
// category strip was a horizontally-scrolling pill row that clipped long
// labels and used a pill selection style unlike the house's restrained
// row pattern (Looks Filter). The fix is OPT-IN (`categoryFilter="rows"`):
// the picker is also used by Trips (`TravelPlannerNewTripScreen`,
// `TripAnchorsScreen`), unreviewed surfaces that must keep the pill strip.

const captured = vi.hoisted(() => ({ pressables: [] as any[], scrollViews: [] as any[] }));

vi.mock('react-native', () => ({
  View: (props: any) => <div>{props.children}</div>,
  ScrollView: (props: any) => {
    captured.scrollViews.push(props);
    return <div data-horizontal={props.horizontal ? 'true' : 'false'}>{props.children}</div>;
  },
  useWindowDimensions: () => ({ height: 844, width: 390 }),
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: any) => (props.visible ? <div>{props.children}</div> : null),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: any) => <span>{props.children}</span>,
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: any) => {
    captured.pressables.push(props);
    return (
      <button type="button" aria-label={props.accessibilityLabel} onClick={props.onPress}>
        {props.children}
      </button>
    );
  },
}));
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme: t } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: t }) };
});

const { ClosetPickerModal } = await import('@/components/closet/closet-picker-modal');
const { radius } = await import('@/constants/theme');

function item(id: string, category: string, title = `${category} ${id}`): ClosetItem {
  return { id, category, title, sketchImageUrl: null, uploadedImageUrl: null } as unknown as ClosetItem;
}

const ITEMS = [
  item('1', 'Outerwear & tailored jackets'),
  item('2', 'Outerwear & tailored jackets'),
  item('3', 'Shoes'),
  item('4', 'Knitwear'),
];

afterEach(() => {
  cleanup();
  captured.pressables = [];
  captured.scrollViews = [];
});

describe('ClosetPickerModal — default (pills) is unchanged for Trips', () => {
  it('renders the horizontal pill strip and no category disclosure row', () => {
    render(<ClosetPickerModal visible items={ITEMS} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(captured.scrollViews.some((p) => p.horizontal)).toBe(true);
    expect(screen.queryByLabelText(/^Category, /)).toBeNull();
    expect(screen.getByText('Select from Closet')).toBeTruthy();
    // The pills still use the pill radius.
    const allPill = captured.pressables.find((p) => p.accessibilityState?.selected === true && Array.isArray(p.style));
    expect(allPill.style[0].borderRadius).toBe(radius.pill);
  });
});

describe('ClosetPickerModal — opt-in rows (#54)', () => {
  it('replaces the pill strip with one disclosure row stating the current category and count', () => {
    render(<ClosetPickerModal visible items={ITEMS} onSelect={vi.fn()} onClose={vi.fn()} categoryFilter="rows" />);
    expect(captured.scrollViews.some((p) => p.horizontal)).toBe(false);
    const row = screen.getByLabelText('Category, All');
    expect(row.textContent).toContain('All · 4');
  });

  it('opens a full-width row list: every label in full, a count each, a check on the selected one', () => {
    render(<ClosetPickerModal visible items={ITEMS} onSelect={vi.fn()} onClose={vi.fn()} categoryFilter="rows" />);
    fireEvent.click(screen.getByLabelText('Category, All'));

    const longRow = screen.getByLabelText('Outerwear & tailored jackets');
    // The full label is rendered (no clamp in a row) with its count.
    expect(longRow.textContent).toContain('Outerwear & tailored jackets');
    expect(longRow.textContent).toContain('2');
    // Same selection treatment as the Looks Filter rows: no pill geometry.
    const rowProps = captured.pressables.filter((p) => p.accessibilityLabel === 'Outerwear & tailored jackets').pop();
    expect(rowProps.scaleOnPress).toBe(false);
    expect(rowProps.style.borderRadius).toBeUndefined();
    const allRow = captured.pressables.filter((p) => p.accessibilityLabel === 'All').pop();
    expect(allRow.accessibilityState).toEqual({ selected: true });
  });

  it('choosing a category filters the grid and collapses the list', () => {
    render(<ClosetPickerModal visible items={ITEMS} onSelect={vi.fn()} onClose={vi.fn()} categoryFilter="rows" />);
    fireEvent.click(screen.getByLabelText('Category, All'));
    fireEvent.click(screen.getByLabelText('Shoes'));

    expect(screen.getByLabelText('Category, Shoes').textContent).toContain('Shoes · 1');
    expect(screen.getByLabelText('Shoes 3')).toBeTruthy();
    expect(screen.queryByLabelText('Knitwear 4')).toBeNull();
  });

  it('selecting an item still hands it to onSelect', () => {
    const onSelect = vi.fn();
    render(<ClosetPickerModal visible items={ITEMS} onSelect={onSelect} onClose={vi.fn()} categoryFilter="rows" />);
    fireEvent.click(screen.getByLabelText('Knitwear 4'));
    expect(onSelect).toHaveBeenCalledWith(ITEMS[3]);
  });
});

describe('Trips insulation — Trip consumers do not opt in (#54)', () => {
  const root = join(__dirname, '..', '..', '..');
  for (const file of ['app/(app)/TravelPlannerNewTripScreen.tsx', 'app/TripAnchorsScreen.tsx']) {
    it(`${file} keeps the default pill strip`, () => {
      const source = readFileSync(join(root, file), 'utf8');
      expect(source).toContain('<ClosetPickerModal');
      expect(source).not.toContain('categoryFilter');
    });
  }

  it('the creation flows opt in', () => {
    for (const file of ['components/forms/StartingPiecesSection.tsx', 'components/forms/StylistOutfitFormView.tsx']) {
      const source = readFileSync(join(root, file), 'utf8');
      expect(source).toContain('categoryFilter="rows"');
    }
  });
});
