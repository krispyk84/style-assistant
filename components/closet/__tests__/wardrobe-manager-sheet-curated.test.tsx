// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { WardrobeCollection } from '@/hooks/use-wardrobes';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Project Swiss Package 05, #30: the Wardrobes management sheet read like
// database folders — the creation form dominated the top of the sheet,
// rename/delete icons were permanently exposed on every row, the input
// carried a "Business wardrobe" placeholder, and the count sat inline with
// the name. The Closet now opts into `variant="curated"`: existing
// wardrobes first (count as a secondary line), rename/delete as explicit
// actions revealed per row, creation as a quiet "New wardrobe" row after
// the list, no example placeholder. The sheet is ALSO opened by Trips
// (`TripModeScreen`, unreviewed — REFINEMENT_PLAN §3), which passes no
// variant and keeps the legacy sheet. Guarantees pinned in both layouts:
// deleting confirms and says garments stay. Fixture data only.

const alertSpy = vi.hoisted(() => ({ alert: vi.fn() }));
const store = vi.hoisted(() => ({ create: vi.fn(async () => ({ id: 'new' })), rename: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) }));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown; testID?: string }) => <div data-testid={props.testID}>{props.children as never}</div>,
  Alert: alertSpy,
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown; variant?: string }) => <span data-variant={props.variant}>{props.children as never}</span>,
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: (props: { name: string }) => <i data-icon={props.name} /> }));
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
vi.mock('@/components/ui/text-input', () => ({
  TextInput: (props: { label?: string; placeholder?: string; value?: string; onChangeText?: (t: string) => void }) => (
    <input aria-label={props.label} placeholder={props.placeholder} value={props.value ?? ''} onChange={(e) => props.onChangeText?.(e.target.value)} />
  ),
}));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: { border: '#E5E5EA', danger: '#FF3B30', text: '#1C1C1E' } } }) }));

const FIXTURE_WARDROBES: WardrobeCollection[] = [
  { id: 'w-a', name: 'Fixture A', description: null, createdAt: '2026-12-14T00:00:00.000Z', updatedAt: '2026-12-14T00:00:00.000Z', memberCount: 4 },
  { id: 'w-b', name: 'Fixture B', description: null, createdAt: '2026-12-14T00:00:00.000Z', updatedAt: '2026-12-14T00:00:00.000Z', memberCount: 1 },
];
vi.mock('@/hooks/use-wardrobes', () => ({
  useWardrobes: () => ({ wardrobes: FIXTURE_WARDROBES, create: store.create, rename: store.rename, remove: store.remove }),
}));

const { WardrobeManagerSheet } = await import('@/components/closet/WardrobeManagerSheet');
const { WardrobePickerSheet } = await import('@/components/closet/WardrobePickerSheet');

afterEach(() => {
  cleanup();
  alertSpy.alert.mockClear();
  store.create.mockClear();
  store.remove.mockClear();
});

describe('#30 — curated management sheet (Closet)', () => {
  it('lists existing wardrobes before any creation control', () => {
    const { container } = render(<WardrobeManagerSheet variant="curated" onClose={vi.fn()} />);
    const text = container.textContent ?? '';
    expect(text.indexOf('Fixture A')).toBeGreaterThan(-1);
    expect(text.indexOf('Fixture A')).toBeLessThan(text.indexOf('New wardrobe'));
    // The creation form is not open by default — no name field until asked.
    expect(screen.queryByTestId('wardrobe-manager-create-form')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('shows each count as secondary metadata, not inline body text', () => {
    render(<WardrobeManagerSheet variant="curated" onClose={vi.fn()} />);
    expect(screen.getByText('4 pieces').getAttribute('data-variant')).toBe('metadata');
    expect(screen.getByText('1 piece').getAttribute('data-variant')).toBe('metadata');
  });

  it('does not expose rename/delete on every row — they appear only from that row\'s More control', () => {
    render(<WardrobeManagerSheet variant="curated" onClose={vi.fn()} />);
    expect(screen.queryByLabelText('Rename Fixture A')).toBeNull();
    expect(screen.queryByLabelText('Delete Fixture A')).toBeNull();
    expect(document.querySelectorAll('[data-icon="trash"]').length).toBe(0);

    fireEvent.click(screen.getByLabelText('More actions for Fixture A'));
    expect(screen.getByLabelText('Rename Fixture A')).toBeTruthy();
    expect(screen.getByLabelText('Delete Fixture A')).toBeTruthy();
    // Only the chosen row opened.
    expect(screen.queryByLabelText('Rename Fixture B')).toBeNull();
  });

  it('delete confirms, says garments stay, and deletes nothing until confirmed', () => {
    render(<WardrobeManagerSheet variant="curated" onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('More actions for Fixture A'));
    fireEvent.click(screen.getByLabelText('Delete Fixture A'));

    expect(alertSpy.alert).toHaveBeenCalledTimes(1);
    const [, message, buttons] = alertSpy.alert.mock.calls[0]!;
    expect(message).toContain('stay in your closet');
    expect(store.remove).not.toHaveBeenCalled();

    const destructive = (buttons as { text: string; onPress?: () => void }[]).find((b) => b.text === 'Delete')!;
    act(() => destructive.onPress?.());
    expect(store.remove).toHaveBeenCalledWith('w-a');
    expect(screen.getByText('Deleting a wardrobe never deletes garments.')).toBeTruthy();
  });

  it('"New wardrobe" opens a name field with no example placeholder, and creates on demand', async () => {
    render(<WardrobeManagerSheet variant="curated" onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('New wardrobe'));

    const field = screen.getByLabelText('Wardrobe name') as HTMLInputElement;
    expect(field.getAttribute('placeholder')).toBeNull();
    expect(document.body.textContent).not.toContain('Business wardrobe');

    fireEvent.change(field, { target: { value: 'Travel' } });
    await act(async () => {
      fireEvent.click(screen.getByText('Create'));
    });
    expect(store.create).toHaveBeenCalledWith('Travel');
  });

  it('rename edits inline from the row\'s actions', () => {
    render(<WardrobeManagerSheet variant="curated" onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('More actions for Fixture B'));
    fireEvent.click(screen.getByLabelText('Rename Fixture B'));
    expect((screen.getByLabelText('Wardrobe name') as HTMLInputElement).value).toBe('Fixture B');
  });
});

describe('#30 — the picker\'s inline "New wardrobe" field', () => {
  it('curated (Closet) has no example placeholder', () => {
    render(<WardrobePickerSheet mode="browse" value={null} onSelect={vi.fn()} onClose={vi.fn()} variant="curated" />);
    fireEvent.click(screen.getByLabelText('New wardrobe'));
    expect(screen.getByRole('textbox').getAttribute('placeholder')).toBeNull();
  });

  it('default (Trips) keeps "Business wardrobe"', () => {
    render(<WardrobePickerSheet mode="browse" value={null} onSelect={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('New wardrobe'));
    expect(screen.getByRole('textbox').getAttribute('placeholder')).toBe('Business wardrobe');
  });
});

describe('#30 — Trips insulation: the default (legacy) layout is unchanged', () => {
  it('without a variant the sheet keeps its legacy form-first layout', () => {
    render(<WardrobeManagerSheet onClose={vi.fn()} />);
    expect(screen.getByText('Manage wardrobes')).toBeTruthy();
    expect((screen.getByLabelText('New wardrobe') as HTMLInputElement).getAttribute('placeholder')).toBe('Business wardrobe');
    expect(screen.getByLabelText('Rename Fixture A')).toBeTruthy();
    expect(screen.getByLabelText('Delete Fixture A')).toBeTruthy();
  });

  const root = join(import.meta.dirname, '..', '..', '..');
  function callSite(relativePath: string, tag: string): string {
    const source = readFileSync(join(root, relativePath), 'utf8');
    const start = source.indexOf(`<${tag}`);
    expect(start).toBeGreaterThan(-1);
    return source.slice(start, source.indexOf('/>', start));
  }

  it('TripModeScreen passes no variant to either wardrobe sheet', () => {
    expect(callSite('app/TripModeScreen.tsx', 'WardrobeManagerSheet')).not.toContain('variant=');
    expect(callSite('app/TripModeScreen.tsx', 'WardrobePickerSheet')).not.toContain('variant=');
  });

  it('the Closet opts into the curated variant for both sheets', () => {
    expect(callSite('app/(app)/closet.tsx', 'WardrobeManagerSheet')).toContain('variant="curated"');
    expect(callSite('app/(app)/closet.tsx', 'WardrobePickerSheet')).toContain('variant="curated"');
  });
});
