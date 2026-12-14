import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { buildAskStylistLabel } from '@/lib/generation-commitment';

// Project Swiss Package 03 — #46 (naming drift) and AC2: each creation mode
// has ONE name, used by the Create sheet entry, the screen/sheet title and
// the primary action, in sentence case. The drift chain this pins out:
// "Ask a stylist" / "Ask a Stylist" / "Talk It Through" / "Generate Looks"
// for a single flow. Source-level on purpose — the three surfaces live in
// different files and render through different providers.

const root = join(__dirname, '..', '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

const createSheet = read('components/create/CreateSheet.tsx');

describe('Create sheet — three entries, sentence case (DNT-R5 structure kept)', () => {
  it('lists exactly the three creation modes by their one name', () => {
    const titles = [...createSheet.matchAll(/title: '([^']+)'/g)].map((m) => m[1]);
    expect(titles).toEqual(['Style a piece', 'Build from closet', 'Ask a stylist']);
  });
});

describe('Entry name ↔ screen title ↔ primary action (#46)', () => {
  it('Style a piece: "Style a piece." title; "Create N looks" action', () => {
    const container = read('components/forms/CreateLookRequestFormContainer.tsx');
    expect(container).toContain('<AppText variant="pageTitle">Style a piece.</AppText>');
    expect(container).toMatch(/`Create \$\{lookForm\.totalLookCount\} looks`/);
  });

  it('Build from closet: "Build from closet." sheet title; "Create N looks" action', () => {
    const sheet = read('components/closet/GenerateOutfitsModal.tsx');
    expect(sheet).toContain('<AppText variant="itemTitle">Build from closet.</AppText>');
    expect(sheet).toContain('const primaryLabel = `Create ${count} look${count === 1 ? \'\' : \'s\'}`;');
  });

  it('Ask a stylist: "Ask a stylist." title; "Ask <stylist> for N looks" action', () => {
    const container = read('components/forms/StylistOutfitFormContainer.tsx');
    expect(container).toContain('<AppText variant="pageTitle">Ask a stylist.</AppText>');
    expect(container).toContain('buildAskStylistLabel(stylistName, STYLIST_LOOK_COUNT)');
    expect(buildAskStylistLabel('Alessandra', 3)).toBe('Ask Alessandra for 3 looks');
    expect(buildAskStylistLabel('Vittorio', 3)).toBe('Ask Vittorio for 3 looks');
    expect(buildAskStylistLabel(null, 3)).toBe('Ask a stylist for 3 looks');
  });

  it('the old drift names are gone from every Ask a stylist surface', () => {
    for (const file of [
      'app/stylist-outfit.tsx',
      'components/forms/StylistOutfitFormContainer.tsx',
      'components/forms/StylistOutfitFormView.tsx',
      'components/forms/StylistBriefInput.tsx',
      'components/create/CreateSheet.tsx',
    ]) {
      const source = read(file).replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
      expect(source, file).not.toMatch(/Talk It Through/);
      expect(source, file).not.toMatch(/Generate .*Looks/);
      expect(source, file).not.toMatch(/['"`>]Ask a Stylist/);
    }
  });
});

describe('Help me choose (#45 / O-9) is named for what it is — it picks a piece, it makes no looks', () => {
  const modal = read('components/closet/HelpMePickModal.tsx');
  const entry = read('components/forms/starting-piece-entry-options.tsx');

  it('the entry row and the sheet share one name', () => {
    expect(entry).toContain("label: 'Help me choose'");
    expect(modal).toContain('<AppText variant="sectionHeading">Help me choose.</AppText>');
    expect(modal).not.toContain('Help Me Pick</AppText>');
  });

  it('its action asks the stylist to CHOOSE — never the Ask a stylist "for N looks" wording', () => {
    expect(modal).toContain("to choose`}");
    expect(modal).not.toMatch(/for \$\{.*\} looks|Looks`/);
  });
});
