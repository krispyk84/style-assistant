// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { LookAnchorItem } from '@/types/look-request';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Terminology change: the per-card badge shown for each "starting piece" in
// the Build Around a Piece form used to read "Primary Anchor" / "Anchor
// Item" — now "Starting Piece" / "Additional Piece". This is a pure copy
// change; the component, its file name, its exported name, and its internal
// prop/hook names (AnchorItemCard, useUploadedImage('anchor-item', ...),
// onToggleSaveToCloset, etc.) are deliberately left untouched, per the
// terminology task's "don't mechanically rename internal concepts" rule —
// the last test below is a lightweight guard that those identifiers still
// exist under their original names.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as any}</div>,
  Pressable: (props: { children?: unknown; onPress?: () => void }) => (
    <button onClick={props.onPress}>{props.children as any}</button>
  ),
  TextInput: (props: { value?: string }) => <input value={props.value} readOnly />,
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <>{props.children}</>,
  textRoleStyle: () => ({}),
}));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => null }));
// ActionPill/OptionalItemRow read the ACTIVE theme via useTheme(); the real
// theme-context pulls in lib/crashlytics → @react-native-firebase (a native
// module vitest cannot transform), so it is mocked at the test boundary like
// every other component test that renders a useTheme() consumer does.
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme: t } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: t }) };
});
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; disabled?: boolean }) => (
    <button onClick={props.disabled ? undefined : props.onPress} disabled={props.disabled}>{props.children as any}</button>
  ),
}));
vi.mock('@/hooks/use-uploaded-image', () => ({
  useUploadedImage: () => ({
    image: null,
    uploadedImage: null,
    isPickingLibrary: false,
    isPickingCamera: false,
    isUploading: false,
    uploadProgress: 0,
    error: null,
    uploadSuccessMessage: null,
    pickFromLibrary: vi.fn(),
    takePhoto: vi.fn(),
    removeImage: vi.fn(),
  }),
}));

const { AnchorItemCard } = await import('@/components/forms/AnchorItemCard');

function fakeItem(): LookAnchorItem {
  return { id: 'item-1', description: '', image: null, uploadedImage: null };
}

function textOf(container: HTMLElement) {
  return (container.textContent ?? '').replace(/\s+/g, ' ').trim();
}

afterEach(() => {
  cleanup();
});

describe('AnchorItemCard — badge terminology', () => {
  it('the primary (first) card reads "Starting piece" once populated, not "Primary Anchor"', () => {
    const { container } = render(
      <AnchorItemCard item={{ ...fakeItem(), description: 'Navy blazer' }} isPrimary removable={false} onChange={vi.fn()} onRemove={vi.fn()} />,
    );
    expect(textOf(container)).toContain('Starting piece');
    expect(textOf(container)).not.toContain('Primary Anchor');
    expect(textOf(container)).not.toContain('Anchor');
  });

  it('a non-primary (additional) card reads "Additional piece" once populated, not "Anchor Item"', () => {
    const { container } = render(
      <AnchorItemCard item={{ ...fakeItem(), description: 'Loafers' }} isPrimary={false} removable onChange={vi.fn()} onRemove={vi.fn()} />,
    );
    expect(textOf(container)).toContain('Additional piece');
    expect(textOf(container)).not.toContain('Anchor Item');
    expect(textOf(container)).not.toContain('Anchor');
  });

  it('#53a (Package 03): an EMPTY primary card never claims "Starting piece · Fixed" — it asks for the piece', () => {
    const { container } = render(
      <AnchorItemCard item={fakeItem()} isPrimary removable={false} onChange={vi.fn()} onRemove={vi.fn()} />,
    );
    const text = textOf(container);
    expect(text).toContain('Add your starting piece');
    expect(text).not.toMatch(/Starting piece/);
    expect(text).not.toMatch(/Fixed/i);
  });

  it('the save-to-closet toggle reads "Save this piece to my closet"', () => {
    const { container } = render(
      <AnchorItemCard
        item={fakeItem()}
        isPrimary
        removable={false}
        onChange={vi.fn()}
        onRemove={vi.fn()}
        showSaveToCloset
        onToggleSaveToCloset={vi.fn()}
      />,
    );
    expect(textOf(container)).toContain('Save this piece to my closet');
    expect(textOf(container)).not.toContain('Save anchor item');
  });
});

describe('AnchorItemCard — internal identifiers deliberately unchanged', () => {
  it('the component keeps its original name and prop shape (not renamed away from "Anchor")', () => {
    // A rename-safety check, not a UI check: this task explicitly forbids
    // mechanically renaming internal concepts (component names, hook
    // categories, route/type names) just to chase the new user-facing copy.
    expect(AnchorItemCard.name).toBe('AnchorItemCard');
  });
});
