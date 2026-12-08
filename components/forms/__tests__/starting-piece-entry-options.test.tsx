// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// WP3 moved Help Me Pick into Style a piece as an optional "Help me choose"
// row in the shared Starting Pieces entry options (empty state and add-piece
// menu alike). This file protects: the row appears only when the closet is
// ready for it (the caller omits `onHelpMeChoose` otherwise), and tapping it
// calls the handler — the four original rows are untouched.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as any}</div>,
  Text: (props: { children?: unknown }) => <span>{props.children as any}</span>,
  Pressable: (props: { children?: unknown; onPress?: () => void }) => (
    <button onClick={(e: { stopPropagation: () => void }) => { e.stopPropagation(); props.onPress?.(); }}>
      {props.children as any}
    </button>
  ),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <>{props.children}</>,
}));
vi.mock('@/constants/theme', () => ({
  spacing: { xs: 6, sm: 10, md: 16, lg: 20, xl: 28, xxl: 36 },
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({ theme: { colors: {}, fonts: { sansMedium: 'System' } } }),
}));

const { StartingPieceEntryOptions } = await import('@/components/forms/starting-piece-entry-options');

function textOf(container: HTMLElement) {
  return (container.textContent ?? '').replace(/\s+/g, ' ').trim();
}

afterEach(() => {
  cleanup();
});

describe('StartingPieceEntryOptions — "Help me choose" row (WP3)', () => {
  it('renders only the four original rows when onHelpMeChoose is omitted', () => {
    const { container } = render(
      <StartingPieceEntryOptions
        onCloset={vi.fn()}
        onCamera={vi.fn()}
        onLibrary={vi.fn()}
        onDescribe={vi.fn()}
      />,
    );
    const text = textOf(container);
    expect(text).toContain('Closet');
    expect(text).toContain('Camera');
    expect(text).toContain('Library');
    expect(text).toContain('Describe');
    expect(text).not.toContain('Help me choose');
  });

  it('renders "Help me choose" as a fifth row when onHelpMeChoose is provided', () => {
    const { container } = render(
      <StartingPieceEntryOptions
        onCloset={vi.fn()}
        onCamera={vi.fn()}
        onLibrary={vi.fn()}
        onDescribe={vi.fn()}
        onHelpMeChoose={vi.fn()}
      />,
    );
    expect(textOf(container)).toContain('Help me choose');
  });

  it('tapping "Help me choose" calls the handler', () => {
    const onHelpMeChoose = vi.fn();
    render(
      <StartingPieceEntryOptions
        onCloset={vi.fn()}
        onCamera={vi.fn()}
        onLibrary={vi.fn()}
        onDescribe={vi.fn()}
        onHelpMeChoose={onHelpMeChoose}
      />,
    );
    fireEvent.click(screen.getByText('Help me choose'));
    expect(onHelpMeChoose).toHaveBeenCalledTimes(1);
  });
});
