// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { WardrobeCollection } from '@/hooks/use-wardrobes';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Project Swiss Package 02, #48: wardrobe-management actions ("New
// wardrobe", "Manage wardrobes") were mixed into the generation scope
// selector. The creation flows now opt into `purpose="generation-scope"`,
// which shows sourcing options only (with wardrobe counts — DNT-R5). The
// shared sheet is ALSO used by Trips (`TripModeScreen`, unreviewed) and by
// Closet, which must keep today's behaviour: the default purpose keeps both
// management rows, and neither call site passes a purpose. Fixture data
// only — no live wardrobe.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <span>{props.children as never}</span>,
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { visible: boolean; children?: unknown }) => (props.visible ? <div>{props.children as never}</div> : null),
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; accessibilityLabel?: string }) => (
    <div role="button" aria-label={props.accessibilityLabel} onClick={() => props.onPress?.()}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; onPress?: () => void }) => <button onClick={props.onPress}>{props.label}</button>,
}));
vi.mock('@/components/ui/text-input', () => ({ TextInput: () => <input /> }));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: {} } }) }));

const FIXTURE_WARDROBES: WardrobeCollection[] = [
  { id: 'w-fixture-a', name: 'Fixture A', description: null, createdAt: '2026-12-14T00:00:00.000Z', updatedAt: '2026-12-14T00:00:00.000Z', memberCount: 4 },
  { id: 'w-fixture-b', name: 'Fixture B', description: null, createdAt: '2026-12-14T00:00:00.000Z', updatedAt: '2026-12-14T00:00:00.000Z', memberCount: 1 },
];
vi.mock('@/hooks/use-wardrobes', () => ({
  useWardrobes: () => ({ wardrobes: FIXTURE_WARDROBES, create: vi.fn() }),
}));

const { WardrobePickerSheet } = await import('@/components/closet/WardrobePickerSheet');

afterEach(() => {
  cleanup();
});

describe('#48 — generation-scope selector shows sourcing options only', () => {
  it('creation-flow usage (purpose="generation-scope") has no management rows', () => {
    render(<WardrobePickerSheet mode="browse" value={null} onSelect={vi.fn()} onClose={vi.fn()} purpose="generation-scope" />);
    expect(screen.queryByLabelText('New wardrobe')).toBeNull();
    expect(screen.queryByLabelText('Manage wardrobes')).toBeNull();
  });

  it('still lists every sourcing option with its wardrobe count', () => {
    const { container } = render(<WardrobePickerSheet mode="browse" value={null} onSelect={vi.fn()} onClose={vi.fn()} purpose="generation-scope" />);
    expect(screen.getByLabelText('All my closet')).toBeTruthy();
    expect(screen.getByLabelText('Fixture A')).toBeTruthy();
    expect(screen.getByLabelText('Fixture B')).toBeTruthy();
    expect(container.textContent).toContain('4 pieces');
    expect(container.textContent).toContain('1 piece');
  });

  it('selecting a sourcing option reports it and starts nothing else', () => {
    const onSelect = vi.fn();
    render(<WardrobePickerSheet mode="browse" value={null} onSelect={onSelect} onClose={vi.fn()} purpose="generation-scope" />);
    fireEvent.click(screen.getByLabelText('Fixture A'));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('w-fixture-a');
  });
});

describe('#48 — Trips insulation: the default usage is unchanged', () => {
  it('the default purpose (Trips / Closet) still shows "New wardrobe" and "Manage wardrobes"', () => {
    const onManageWardrobes = vi.fn();
    render(<WardrobePickerSheet mode="browse" value={null} onSelect={vi.fn()} onClose={vi.fn()} onManageWardrobes={onManageWardrobes} />);
    expect(screen.getByLabelText('New wardrobe')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Manage wardrobes'));
    expect(onManageWardrobes).toHaveBeenCalledTimes(1);
  });

  const root = join(import.meta.dirname, '..', '..', '..');
  function pickerCallSite(relativePath: string): string {
    const source = readFileSync(join(root, relativePath), 'utf8');
    const start = source.indexOf('<WardrobePickerSheet');
    expect(start).toBeGreaterThan(-1);
    return source.slice(start, source.indexOf('/>', start));
  }

  it('TripModeScreen keeps the default purpose and its manager hand-off', () => {
    const callSite = pickerCallSite('app/TripModeScreen.tsx');
    expect(callSite).not.toContain('purpose=');
    expect(callSite).toContain('onManageWardrobes=');
  });

  it('Closet keeps the default purpose', () => {
    expect(pickerCallSite('app/(app)/closet.tsx')).not.toContain('purpose=');
  });

  it('every creation flow opts into the sourcing-only selector', () => {
    expect(pickerCallSite('components/closet/GenerateOutfitsModal.tsx')).toContain('purpose="generation-scope"');
    // Package 03: Style a piece and Ask a stylist share one sourcing
    // section (ClosetSourcingSection), which mounts the picker.
    expect(pickerCallSite('components/forms/ClosetSourcingSection.tsx')).toContain('purpose="generation-scope"');
    for (const file of ['components/forms/CreateLookRequestFormView.tsx', 'components/forms/StylistOutfitFormView.tsx']) {
      const source = readFileSync(join(root, file), 'utf8');
      expect(source).toContain('<ClosetSourcingSection');
    }
  });
});
