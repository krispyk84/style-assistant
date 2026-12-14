// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import { darkTheme, lightTheme } from '@/constants/themes';
import { motion, radius } from '@/constants/theme';
import { shortenGarmentDisplayName } from '@/lib/garment-display-name';
import type { LookAnchorItem } from '@/types/look-request';

// ── Why this file exists ─────────────────────────────────────────────────────
// Phase 02B pilot — Style a piece (brief). Pins the 02A contracts as
// exercised on this surface, so a later change can't silently reintroduce
// the legacy residue this pilot removed:
//   - interaction hierarchy: image-led tiles use PressableScale (scale +
//     opacity) with a button role and a label; list/checkbox rows use
//     PressableScale with scaleOnPress={false}; every icon-only control is
//     labelled; disabled rests at motion.press.opacityDisabled (0.5).
//   - ActionPill fullWidth really is equal-width: flex: 1 must land on the
//     OUTER Pressable (containerStyle), not only the inner animated view
//     (docs/phase-02a-interaction-contracts.md).
//   - look-form-primitives read the ACTIVE theme (useTheme), not the static
//     light `theme` — the 02A-audit finding that left ActionPill /
//     OptionalItemRow light-only.
//   - sheet titles use the `itemTitle` role, never a tracked uppercase
//     eyebrow; inline form errors use the `secondaryBody` role.
// The theme mock is switchable (light/dark) via hoisted state, so the
// dark-mode assertions below prove the active theme is actually read.

const state = vi.hoisted(() => ({ theme: null as unknown as typeof lightTheme }));

const captured = vi.hoisted(() => ({
  views: [] as any[],
  pressables: [] as any[],
  texts: [] as any[],
  icons: [] as any[],
  switches: [] as any[],
}));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown; style?: unknown }) => {
    captured.views.push(props);
    return <div>{props.children as any}</div>;
  },
  Pressable: (props: { children?: unknown; onPress?: () => void }) => {
    captured.pressables.push(props);
    return <button onClick={props.onPress}>{props.children as any}</button>;
  },
  Switch: (props: unknown) => {
    captured.switches.push(props);
    return null;
  },
  TextInput: (props: { value?: string }) => <input value={props.value} readOnly />,
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: state.theme }) }));
vi.mock('@/components/ui/app-icon', () => ({
  AppIcon: (props: unknown) => {
    captured.icons.push(props);
    return null;
  },
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => {
    captured.texts.push(props);
    return <span>{props.children as any}</span>;
  },
  textRoleStyle: () => ({ fontFamily: 'Switzer-Regular', fontSize: 16 }),
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; disabled?: boolean }) => {
    captured.pressables.push(props);
    return (
      <button onClick={props.disabled ? undefined : props.onPress} disabled={props.disabled}>
        {props.children as any}
      </button>
    );
  },
}));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { children?: unknown }) => <div>{props.children as any}</div>,
}));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => null }));
// Only MAX_STARTING_PIECES is used from this module; the real hook pulls in
// the upload/closet service chain (expo-image-picker → expo-modules-core),
// which has no place in a jsdom contract test.
vi.mock('@/components/forms/useStartingPieces', () => ({ MAX_STARTING_PIECES: 5 }));
vi.mock('@/components/closet/closet-picker-modal', () => ({ ClosetPickerModal: () => null }));
vi.mock('@/components/ui/selection-sheet', () => ({ SelectionSheet: () => null }));
vi.mock('@/components/ui/segmented-control', () => ({ SegmentedControl: () => null }));
vi.mock('@/lib/closet-readiness', () => ({ evaluateClosetReadiness: () => ({ ready: false }) }));
// Commit 9 wired the wardrobe picker into CreateLookRequestFormView; its
// hook pulls lib/db/client (expo-sqlite) into this jsdom contract test.
// Mock at the hook boundary, the same pattern as the other form/results
// suites — the view's wardrobe UI is covered by the hook/service tests.
// Commit 9 wired the wardrobe sheets into CreateLookRequestFormView; the
// sheets import PrimaryButton, which imports expo-router's Link —
// unparseable JSX under jsdom. Mock expo-router at the boundary (the
// established pattern in app/results tests); the link branch of
// PrimaryButton is not what this contract file pins.
vi.mock('expo-router', () => ({ Link: ({ children }: { children?: unknown }) => children ?? null }));
vi.mock('@/hooks/use-wardrobes', () => ({ useWardrobes: () => ({ wardrobes: [], getName: () => null }) }));

const { StartingPieceTile, AddStartingPieceTile } = await import('@/components/forms/StartingPieceTile');
const { ActionPill, OptionalItemRow } = await import('@/components/forms/look-form-primitives');
const { StartingPieceDetailSheet } = await import('@/components/forms/StartingPieceDetailSheet');
const { StartingPieceEntryOptions } = await import('@/components/forms/starting-piece-entry-options');
const { PreferencesSection } = await import('@/components/forms/PreferencesSection');
const { StartingPiecesSection } = await import('@/components/forms/StartingPiecesSection');
const { CreateLookRequestFormView } = await import('@/components/forms/CreateLookRequestFormView');

function fakeItem(overrides: Partial<LookAnchorItem> = {}): LookAnchorItem {
  return { id: 'piece-1', description: 'Navy wool blazer', image: null, uploadedImage: null, ...overrides };
}

function resetCaptured() {
  captured.views = [];
  captured.pressables = [];
  captured.texts = [];
  captured.icons = [];
  captured.switches = [];
}

beforeEach(() => {
  state.theme = lightTheme;
});

afterEach(() => {
  cleanup();
  resetCaptured();
});

describe('StartingPieceTile — image-led option tile', () => {
  it('is a labelled button carrying the shortened garment name', () => {
    render(<StartingPieceTile item={fakeItem()} onPress={vi.fn()} />);
    const tile = captured.pressables.find((p) => p.accessibilityRole === 'button');
    expect(tile).toBeDefined();
    expect(tile.accessibilityLabel).toBe(shortenGarmentDisplayName('Navy wool blazer'));
    // flex: 1 sits on the outer Pressable (containerStyle), not the animated node.
    expect(tile.containerStyle).toEqual({ flex: 1 });
  });

  it('#50 (Package 03): a long anchor name wraps in full — no line clamp, no mid-word truncation', () => {
    const description = 'Grey medium herringbone wool blazer';
    render(<StartingPieceTile item={fakeItem({ description })} onPress={vi.fn()} />);
    const name = captured.texts.find((t) => t.testID === 'starting-piece-tile-name');
    expect(name).toBeDefined();
    expect(name.numberOfLines).toBeUndefined();
    expect(name.variant).toBe('label');
    // The whole shortened name is rendered — nothing is cut off in code.
    expect(name.children).toBe(shortenGarmentDisplayName(description));
    expect(String(name.children)).toMatch(/herringbone/i);
  });

  it('the Add tile is a labelled button and rests at the token disabled opacity', () => {
    render(<AddStartingPieceTile onPress={vi.fn()} disabled />);
    const tile = captured.pressables.find((p) => p.accessibilityLabel === 'Add piece');
    expect(tile.accessibilityRole).toBe('button');
    expect(tile.accessibilityState).toEqual({ disabled: true });
    expect(tile.containerStyle.opacity).toBe(motion.press.opacityDisabled);
    expect(tile.containerStyle.opacity).toBe(0.5);
  });
});

describe('ActionPill / OptionalItemRow — form primitives', () => {
  it('a fullWidth pill puts flex: 1 on the outer Pressable (equal-width row)', () => {
    render(<ActionPill fullWidth icon="image" label="Library" onPress={vi.fn()} />);
    const pill = captured.pressables.find((p) => p.accessibilityLabel === 'Library');
    expect(pill.containerStyle).toEqual({ flex: 1 });
  });

  it('a non-fullWidth pill gets no outer flex', () => {
    render(<ActionPill icon="image" label="Library" onPress={vi.fn()} />);
    const pill = captured.pressables.find((p) => p.accessibilityLabel === 'Library');
    expect(pill.containerStyle).toBeUndefined();
  });

  it('OptionalItemRow is a checkbox row with checked state and the token disabled opacity', () => {
    render(<OptionalItemRow label="Include a bag" checked disabled onToggle={vi.fn()} />);
    const row = captured.pressables.find((p) => p.accessibilityLabel === 'Include a bag');
    expect(row.accessibilityRole).toBe('checkbox');
    expect(row.accessibilityState).toEqual({ checked: true, disabled: true });
    expect(row.style.opacity).toBe(motion.press.opacityDisabled);
  });

  it('OptionalItemRow reads the ACTIVE theme, not the static light theme', () => {
    state.theme = darkTheme;
    render(<OptionalItemRow label="Include a bag" checked onToggle={vi.fn()} />);
    const check = captured.icons.find((i) => i.name === 'check-circle');
    expect(check.color).toBe(darkTheme.colors.accent);
    expect(check.color).not.toBe(lightTheme.colors.accent);
  });
});

describe('StartingPieceDetailSheet', () => {
  it('the close control is labelled and lifted to the 44pt touch-target floor', () => {
    render(
      <StartingPieceDetailSheet
        item={fakeItem()}
        isUploading={false}
        onChangeDescription={vi.fn()}
        onReplaceFromCamera={vi.fn()}
        onReplaceFromLibrary={vi.fn()}
        onReplaceFromCloset={vi.fn()}
        onRemove={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const close = captured.pressables.find((p) => p.accessibilityLabel === 'Close');
    expect(close.accessibilityRole).toBe('button');
    // 22pt glyph + 11pt hitSlop each side = 44pt.
    expect(close.hitSlop).toBe(11);
    expect(close.scaleOnPress).toBe(false);
  });

  it('the sheet title is an itemTitle, never a tracked uppercase eyebrow', () => {
    render(
      <StartingPieceDetailSheet
        item={fakeItem()}
        isUploading={false}
        onChangeDescription={vi.fn()}
        onReplaceFromCamera={vi.fn()}
        onReplaceFromLibrary={vi.fn()}
        onReplaceFromCloset={vi.fn()}
        onRemove={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const title = captured.texts.find((t) => t.children === 'Starting piece');
    expect(title.variant).toBe('itemTitle');
    expect(title.style).toBeUndefined();
  });

  it('remove is a labelled button; save-to-closet is a checkbox row reporting its state', () => {
    render(
      <StartingPieceDetailSheet
        item={fakeItem()}
        isUploading={false}
        onChangeDescription={vi.fn()}
        onReplaceFromCamera={vi.fn()}
        onReplaceFromLibrary={vi.fn()}
        onReplaceFromCloset={vi.fn()}
        onRemove={vi.fn()}
        onClose={vi.fn()}
        showSaveToCloset
        saveToCloset
        onToggleSaveToCloset={vi.fn()}
      />,
    );
    const remove = captured.pressables.find((p) => p.accessibilityLabel === 'Remove this piece');
    expect(remove.accessibilityRole).toBe('button');
    const save = captured.pressables.find((p) => p.accessibilityLabel === 'Save this piece to my closet');
    expect(save.accessibilityRole).toBe('checkbox');
    expect(save.accessibilityState).toEqual({ checked: true });
  });
});

describe('StartingPieceEntryOptions', () => {
  it('every entry row carries the button role', () => {
    render(
      <StartingPieceEntryOptions onCloset={vi.fn()} onCamera={vi.fn()} onLibrary={vi.fn()} onDescribe={vi.fn()} />,
    );
    const rows = captured.pressables.filter((p) => p.accessibilityRole === 'button');
    expect(rows).toHaveLength(4);
  });
});

describe('StartingPiecesSection — add menu + errors', () => {
  function fakeForm(overrides: Record<string, unknown> = {}) {
    return {
      items: [],
      anchorError: null,
      closetItems: [],
      isClosetPickerVisible: false,
      isAddMenuVisible: false,
      sheetItem: null,
      isUploading: false,
      canAddMore: () => true,
      openAddMenu: vi.fn(),
      closeAddMenu: vi.fn(),
      openClosetPicker: vi.fn(),
      closeClosetPicker: vi.fn(),
      handleClosetItemSelected: vi.fn(),
      openCamera: vi.fn(),
      openLibrary: vi.fn(),
      openDescribeNew: vi.fn(),
      openSheetFor: vi.fn(),
      closeSheet: vi.fn(),
      updateSheetItemDescription: vi.fn(),
      removeSheetItem: vi.fn(),
      replaceSheetItemPhotoFromCamera: vi.fn(),
      replaceSheetItemPhotoFromLibrary: vi.fn(),
      replaceSheetItemPhotoFromCloset: vi.fn(),
      shouldAddAnchorToCloset: false,
      showSaveToClosetForSheetItem: false,
      toggleShouldAddAnchorToCloset: vi.fn(),
      ...overrides,
    } as any;
  }

  it('the add-menu sheet title is an itemTitle, never a tracked eyebrow', () => {
    render(<StartingPiecesSection form={fakeForm({ isAddMenuVisible: true })} />);
    const title = captured.texts.find((t) => t.children === 'Add a piece');
    expect(title.variant).toBe('itemTitle');
    expect(title.style).toBeUndefined();
  });

  it('the anchor error renders as secondaryBody in danger, not the default body role', () => {
    render(<StartingPiecesSection form={fakeForm({ anchorError: 'Add a photo, a description, or both before continuing.' })} />);
    const error = captured.texts.find((t) => t.children === 'Add a photo, a description, or both before continuing.');
    expect(error.variant).toBe('secondaryBody');
    expect(error.style.color).toBe(lightTheme.colors.danger);
  });
});

describe('PreferencesSection — disclosure, season row, style chips', () => {
  function fakeLookForm(overrides: Record<string, unknown> = {}) {
    return {
      isPreferencesExpanded: true,
      setIsPreferencesExpanded: vi.fn(),
      selectedSeason: null,
      setSelectedSeason: vi.fn(),
      vibeKeywords: 'Minimalist',
      setVibeKeywords: vi.fn(),
      toggleVibeKeyword: vi.fn(),
      includeBag: false,
      includeHat: true,
      toggleIncludeBag: vi.fn(),
      toggleIncludeHat: vi.fn(),
      additionalDetails: '',
      setAdditionalDetails: vi.fn(),
      ...overrides,
    } as any;
  }

  it('the season row is a labelled button stating its current value', () => {
    render(<PreferencesSection lookForm={fakeLookForm()} />);
    const season = captured.pressables.find((p) => p.accessibilityLabel === 'Season, Automatic');
    expect(season.accessibilityRole).toBe('button');
    expect(season.scaleOnPress).toBe(false);
  });

  it('style chips report selected state per keyword', () => {
    render(<PreferencesSection lookForm={fakeLookForm()} />);
    const selected = captured.pressables.find((p) => p.accessibilityLabel === 'Minimalist');
    expect(selected.accessibilityState).toEqual({ selected: true });
    const unselected = captured.pressables.find((p) => p.accessibilityLabel === 'Streetwear');
    expect(unselected.accessibilityState).toEqual({ selected: false });
  });
});

const NO_SOURCING = { effectiveClosetOnly: false, showToggle: false, note: null };

describe('CreateLookRequestFormView — formality rows', () => {
  function fakeLookForm(overrides: Record<string, unknown> = {}) {
    return {
      selectedTiers: ['casual'],
      tierError: null,
      toggleTier: vi.fn(),
      closetOnly: false,
      toggleClosetOnly: vi.fn(),
      lookCount: 1,
      setLookCount: vi.fn(),
      isPreferencesExpanded: false,
      setIsPreferencesExpanded: vi.fn(),
      selectedSeason: null,
      setSelectedSeason: vi.fn(),
      vibeKeywords: '',
      setVibeKeywords: vi.fn(),
      toggleVibeKeyword: vi.fn(),
      includeBag: false,
      includeHat: false,
      toggleIncludeBag: vi.fn(),
      toggleIncludeHat: vi.fn(),
      additionalDetails: '',
      setAdditionalDetails: vi.fn(),
      ...overrides,
    } as any;
  }

  function fakeStartingPieces() {
    return {
      items: [],
      anchorError: null,
      closetItems: [],
      isClosetPickerVisible: false,
      isAddMenuVisible: false,
      sheetItem: null,
      isUploading: false,
      canAddMore: () => true,
      openAddMenu: vi.fn(),
      closeAddMenu: vi.fn(),
      openClosetPicker: vi.fn(),
      closeClosetPicker: vi.fn(),
      handleClosetItemSelected: vi.fn(),
      openCamera: vi.fn(),
      openLibrary: vi.fn(),
      openDescribeNew: vi.fn(),
      openSheetFor: vi.fn(),
      closeSheet: vi.fn(),
      updateSheetItemDescription: vi.fn(),
      removeSheetItem: vi.fn(),
      replaceSheetItemPhotoFromCamera: vi.fn(),
      replaceSheetItemPhotoFromLibrary: vi.fn(),
      replaceSheetItemPhotoFromCloset: vi.fn(),
      shouldAddAnchorToCloset: false,
      showSaveToClosetForSheetItem: false,
      toggleShouldAddAnchorToCloset: vi.fn(),
    } as any;
  }

  it('each formality row is a labelled checkbox row', () => {
    render(
      <CreateLookRequestFormView startingPieces={fakeStartingPieces()} lookForm={fakeLookForm()} sourcing={NO_SOURCING} />,
    );
    for (const label of ['Business', 'Smart Casual', 'Casual']) {
      const row = captured.pressables.find((p) => p.accessibilityLabel === label);
      expect(row.accessibilityRole).toBe('checkbox');
      expect(row.scaleOnPress).toBe(false);
    }
    const casual = captured.pressables.find((p) => p.accessibilityLabel === 'Casual');
    expect(casual.accessibilityState).toEqual({ checked: true });
  });

  it('the tier error renders as secondaryBody in danger', () => {
    render(
      <CreateLookRequestFormView
        startingPieces={fakeStartingPieces()}
        lookForm={fakeLookForm({ tierError: 'Select at least one formality.' })}
        sourcing={NO_SOURCING}
      />,
    );
    const error = captured.texts.find((t) => t.children === 'Select at least one formality.');
    expect(error.variant).toBe('secondaryBody');
    expect(error.style.color).toBe(lightTheme.colors.danger);
  });

  it('the locked-tier row uses the radius token, not a literal', () => {
    render(
      <CreateLookRequestFormView
        startingPieces={fakeStartingPieces()}
        lookForm={fakeLookForm()}
        lockedTier="business"
        sourcing={NO_SOURCING}
      />,
    );
    const locked = captured.views.find((v) => v.style?.backgroundColor === lightTheme.colors.subtleSurface);
    expect(locked.style.borderRadius).toBe(radius.md);
  });
});
