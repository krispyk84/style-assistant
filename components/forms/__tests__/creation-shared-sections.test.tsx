// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// Project Swiss Package 03 — the shared creation sections (#52, #53, #55):
//   - ClosetSourcingSection (Style a piece + Ask a stylist): never silent
//     about whether looks come from the user's wardrobe (D03);
//   - FormalityRows (all three modes): one row geometry, visible selected
//     state, single vs multiple semantics;
//   - StylistOutfitFormView: the unambiguous starting-piece state (#53a),
//     optional guidance marked optional (#53d), opt-in picker rows (#54).

const captured = vi.hoisted(() => ({ pressables: [] as any[], switches: [] as any[], pickers: [] as any[], icons: [] as any[] }));

vi.mock('react-native', () => ({
  View: (props: any) => <div>{props.children}</div>,
  Switch: (props: any) => {
    captured.switches.push(props);
    return <input type="checkbox" aria-label={props.accessibilityLabel} checked={props.value} onChange={props.onValueChange} />;
  },
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme: t } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: t }) };
});
vi.mock('@/components/ui/app-icon', () => ({
  AppIcon: (props: any) => {
    captured.icons.push(props);
    return null;
  },
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: any) => <span data-testid={props.testID}>{props.children}</span>,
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
vi.mock('@/components/ui/selection-sheet', () => ({
  SelectionSheet: (props: any) => <div data-testid={`sheet-${props.title}`}>{props.options.map((o: any) => o.label).join('|')}</div>,
}));
vi.mock('@/hooks/use-wardrobes', () => ({
  useWardrobes: () => ({ wardrobes: [{ id: 'w-business', name: 'Business Wardrobe' }], isLoading: false }),
}));
vi.mock('@/components/closet/WardrobeSelector', () => ({
  WardrobeSelector: (props: any) => (
    <button type="button" data-testid="wardrobe-selector" onClick={props.onPress}>
      {props.value ? props.wardrobes.find((w: any) => w.id === props.value)?.name : 'All my closet'}
    </button>
  ),
}));
vi.mock('@/components/closet/WardrobePickerSheet', () => ({
  WardrobePickerSheet: (props: any) => <div data-testid="wardrobe-picker" data-purpose={props.purpose} />,
}));
vi.mock('@/components/closet/closet-picker-modal', () => ({
  ClosetPickerModal: (props: any) => {
    captured.pickers.push(props);
    return null;
  },
}));
vi.mock('@/components/forms/AnchorItemCard', () => ({ AnchorItemCard: () => <div data-testid="anchor-card" /> }));
vi.mock('@/components/forms/StylistPicker', () => ({ StylistPicker: () => <div data-testid="stylist-picker" /> }));
vi.mock('@/components/forms/StylistBriefInput', () => ({ StylistBriefInput: () => <div data-testid="brief" /> }));
vi.mock('@/lib/stylists', () => ({
  STYLISTS: [
    { id: 'vittorio', name: 'Vittorio' },
    { id: 'alessandra', name: 'Alessandra' },
  ],
}));

const { ClosetSourcingSection } = await import('@/components/forms/ClosetSourcingSection');
const { FormalityRows } = await import('@/components/forms/FormalityRows');
const { StylistOutfitFormView } = await import('@/components/forms/StylistOutfitFormView');

afterEach(() => {
  cleanup();
  captured.pressables = [];
  captured.switches = [];
  captured.pickers = [];
  captured.icons = [];
});

const noop = () => {};

describe('ClosetSourcingSection — never silent (D03, #52)', () => {
  it('ready + on: the switch, a sentence stating the effect, and the wardrobe scope row', () => {
    render(
      <ClosetSourcingSection
        sourcing={{ effectiveClosetOnly: true, showToggle: true, note: null }}
        closetOnly
        onToggleClosetOnly={noop}
        collectionId="w-business"
        onSelectCollection={noop}
      />,
    );
    expect(screen.getByText('Your wardrobe.')).toBeTruthy();
    expect(screen.getByLabelText('Use only pieces I own')).toBeTruthy();
    expect(screen.getByTestId('closet-sourcing-state').textContent).toBe('Everything added to your starting piece comes from your closet.');
    expect(screen.getByTestId('wardrobe-selector').textContent).toBe('Business Wardrobe');
  });

  it('ready + off: explicit permission is stated; no scope row', () => {
    render(
      <ClosetSourcingSection
        sourcing={{ effectiveClosetOnly: false, showToggle: true, note: null }}
        closetOnly={false}
        onToggleClosetOnly={noop}
        collectionId={null}
        onSelectCollection={noop}
      />,
    );
    expect(screen.getByTestId('closet-sourcing-state').textContent).toBe("Looks may include pieces you don't own.");
    expect(screen.queryByTestId('wardrobe-selector')).toBeNull();
  });

  it('below readiness: no switch, the note states the effective sourcing', () => {
    const note = "Your closet is still small, so looks may include pieces you don't own. Add 2 more bottoms to style from your closet only.";
    render(
      <ClosetSourcingSection
        sourcing={{ effectiveClosetOnly: false, showToggle: false, note }}
        closetOnly
        onToggleClosetOnly={noop}
        collectionId={null}
        onSelectCollection={noop}
      />,
    );
    expect(captured.switches).toHaveLength(0);
    expect(screen.getByTestId('closet-sourcing-state').textContent).toBe(note);
  });

  it('while the closet loads: renders nothing (no claim either way)', () => {
    const { container } = render(
      <ClosetSourcingSection
        sourcing={{ effectiveClosetOnly: true, showToggle: false, note: null }}
        closetOnly
        onToggleClosetOnly={noop}
        collectionId={null}
        onSelectCollection={noop}
      />,
    );
    expect(container.textContent).toBe('');
  });

  it('the scope picker is the sourcing-only generation-scope selector (#48), and opening it changes nothing', () => {
    const onSelectCollection = vi.fn();
    const onToggle = vi.fn();
    render(
      <ClosetSourcingSection
        sourcing={{ effectiveClosetOnly: true, showToggle: true, note: null }}
        closetOnly
        onToggleClosetOnly={onToggle}
        collectionId={null}
        onSelectCollection={onSelectCollection}
      />,
    );
    fireEvent.click(screen.getByTestId('wardrobe-selector'));
    expect(screen.getByTestId('wardrobe-picker').dataset.purpose).toBe('generation-scope');
    expect(onSelectCollection).not.toHaveBeenCalled();
    expect(onToggle).not.toHaveBeenCalled();
  });
});

describe('FormalityRows — one component, two semantics (#55, AC10)', () => {
  const options = [
    { value: 'business', label: 'Business' },
    { value: 'casual', label: 'Casual' },
  ] as const;

  it('multiple: checkbox rows, check-circle / circle on every row', () => {
    render(<FormalityRows options={options} selected={['casual']} onPress={noop} selectionMode="multiple" />);
    const casual = captured.pressables.find((p) => p.accessibilityLabel === 'Casual');
    expect(casual.accessibilityRole).toBe('checkbox');
    expect(casual.accessibilityState).toEqual({ checked: true });
    expect(captured.icons.map((i) => i.name)).toEqual(['circle', 'check-circle']);
  });

  it('single: button rows with a selected state, a trailing check only on the chosen row', () => {
    render(<FormalityRows options={options} selected={['business']} onPress={noop} selectionMode="single" />);
    const business = captured.pressables.find((p) => p.accessibilityLabel === 'Business');
    expect(business.accessibilityRole).toBe('button');
    expect(business.accessibilityState).toEqual({ selected: true });
    expect(captured.icons.map((i) => i.name)).toEqual(['check']);
  });

  it('same gesture and geometry either way: opacity-only press, hairline rows', () => {
    render(<FormalityRows options={options} selected={[]} onPress={noop} selectionMode="single" />);
    render(<FormalityRows options={options} selected={[]} onPress={noop} selectionMode="multiple" />);
    for (const row of captured.pressables) {
      expect(row.scaleOnPress).toBe(false);
      expect(row.style.flexDirection).toBe('row');
    }
  });
});

describe('StylistOutfitFormView — Package 03', () => {
  function anchorForm(overrides: Record<string, unknown> = {}) {
    return {
      anchorItems: [{ id: 'empty', description: '', image: null, uploadedImage: null }],
      anchorError: null,
      showAddToClosetCheckbox: false,
      shouldAddAnchorToCloset: false,
      closetItems: [],
      closetPickerVisible: false,
      populatedAnchorItems: [],
      updateAnchorItem: noop,
      addAnchorItem: vi.fn(),
      removeAnchorItem: noop,
      handlePickFromCloset: noop,
      toggleShouldAddAnchorToCloset: noop,
      handleClosetItemSelected: noop,
      handleClosetPickerClose: noop,
      ...overrides,
    } as any;
  }
  function stylistForm(overrides: Record<string, unknown> = {}) {
    return {
      stylistId: 'alessandra',
      stylistBrief: '',
      closetOnly: false,
      collectionId: null,
      formality: null,
      occasion: null,
      stylistError: null,
      briefError: null,
      selectStylist: noop,
      updateBrief: noop,
      toggleClosetOnly: noop,
      selectCollection: noop,
      setFormality: vi.fn(),
      setOccasion: vi.fn(),
      ...overrides,
    } as any;
  }
  const sourcing = { effectiveClosetOnly: false, showToggle: true, note: null };

  it('#53a: an empty form shows no "1/5" count and no "add another" action', () => {
    render(<StylistOutfitFormView anchorForm={anchorForm()} stylistForm={stylistForm()} sourcing={sourcing} submitError={null} />);
    expect(screen.queryByTestId('starting-piece-count')).toBeNull();
    expect(screen.queryByLabelText('Add another piece')).toBeNull();
  });

  it('#53a: once the piece has content, the count and "Add another piece" appear', () => {
    const populated = [{ id: 'a1', description: 'Navy blazer', image: null, uploadedImage: null }];
    render(
      <StylistOutfitFormView
        anchorForm={anchorForm({ anchorItems: populated, populatedAnchorItems: populated })}
        stylistForm={stylistForm()}
        sourcing={sourcing}
        submitError={null}
      />,
    );
    expect(screen.getByTestId('starting-piece-count').textContent).toBe('1/5');
    expect(screen.getByLabelText('Add another piece')).toBeTruthy();
  });

  it('#53d: occasion and formality are one optional section; unset means the stylist decides', () => {
    render(<StylistOutfitFormView anchorForm={anchorForm()} stylistForm={stylistForm()} sourcing={sourcing} submitError={null} />);
    expect(screen.getByText('Occasion and formality.')).toBeTruthy();
    expect(screen.getByText('Optional')).toBeTruthy();
    expect(screen.getByLabelText('Occasion, Any')).toBeTruthy();
    expect(screen.getByLabelText('Formality, Let Alessandra decide')).toBeTruthy();
  });

  it('#53d: the formality sheet offers "Let <stylist> decide" plus the three tiers; opening it changes nothing', () => {
    const form = stylistForm();
    render(<StylistOutfitFormView anchorForm={anchorForm()} stylistForm={form} sourcing={sourcing} submitError={null} />);
    fireEvent.click(screen.getByLabelText('Formality, Let Alessandra decide'));
    expect(screen.getByTestId('sheet-Formality').textContent).toBe('Let Alessandra decide|Business|Smart Casual|Casual');
    expect(form.setFormality).not.toHaveBeenCalled();
  });

  it('#54: the closet picker opts into the restrained category rows', () => {
    render(<StylistOutfitFormView anchorForm={anchorForm()} stylistForm={stylistForm()} sourcing={sourcing} submitError={null} />);
    expect(captured.pickers.at(-1).categoryFilter).toBe('rows');
  });

  it('#55: shared section headings match Style a piece', () => {
    render(<StylistOutfitFormView anchorForm={anchorForm()} stylistForm={stylistForm()} sourcing={sourcing} submitError={null} />);
    expect(screen.getByText('Starting pieces.')).toBeTruthy();
    expect(screen.getByText('Your wardrobe.')).toBeTruthy();
    expect(screen.getByText('Your stylist.')).toBeTruthy();
  });
});
