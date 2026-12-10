import { readdirSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';

// Project Swiss, Phase 02 — regression safeguard for the "stray tab" bug:
// BuildInfoSection.tsx / useBuildInfo.ts (Phase 02 Build Provenance) were
// added to this route directory without a matching <Tabs.Screen ... href:
// null /> entry in _layout.tsx, so Expo Router auto-registered them as two
// extra, unlabeled bottom-tab destinations on a real device build.
//
// A pure fs + source-text check (no RN runtime, no Expo Router import —
// this directory can't be rendered under vitest) that pins BOTH halves of
// the contract going forward: (1) the five real tabs are exactly Home /
// Week / Create / Looks / Closet, in that order, and (2) every .ts/.tsx
// file that actually lives in this route directory has a matching
// <Tabs.Screen name="..."> entry in _layout.tsx (visible or href:null) — so
// a future hook/component dropped in here without updating the hidden list
// fails this test immediately, instead of surfacing as a stray tab icon on
// a physical device.
//
// Project Swiss, Phase 02B physical-device follow-up (Dec 2026):
// BuildInfoSection.tsx / useBuildInfo.ts were moved out of this directory
// entirely, into components/settings/ — Expo Router evaluates every file
// here to build its route manifest regardless of href:null, and a
// simulator dev-client run caught useBuildInfo's expo-clipboard import
// throwing at that eager eval time. href:null hides a tab icon; it does
// not remove a non-screen file's evaluation risk from the route graph.
// This test still guards every *remaining* file in this directory the
// same way — the right long-term shape is for app/(app)/ to hold only
// real screens plus the hooks/components a screen can't be split without,
// not zero non-screen files.

const appDir = dirname(fileURLToPath(import.meta.url)) + '/..';

function parseTabsScreens(): { name: string; hidden: boolean }[] {
  const source = readFileSync(join(appDir, '_layout.tsx'), 'utf8');
  const chunks = source.split('<Tabs.Screen').slice(1);
  return chunks
    .map((chunk) => {
      const name = chunk.match(/name="([^"]+)"/)?.[1];
      const hidden = /href:\s*null/.test(chunk);
      return name ? { name, hidden } : null;
    })
    .filter((r): r is { name: string; hidden: boolean } => r !== null);
}

describe('app/(app) tab navigation', () => {
  it('registers exactly five visible tabs, in order: Home, Week, Create, Looks, Closet', () => {
    const registrations = parseTabsScreens();
    const visibleNames = registrations.filter((r) => !r.hidden).map((r) => r.name);
    expect(visibleNames).toEqual(['home', 'week', 'create', 'history', 'closet']);
  });

  it('accounts for every file in this route directory — hooks/components/utilities must be explicitly hidden, never left unregistered', () => {
    const registrations = parseTabsScreens();
    const registeredNames = new Set(registrations.map((r) => r.name));

    const files = readdirSync(appDir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .filter((name) => name !== '_layout.tsx' && (name.endsWith('.ts') || name.endsWith('.tsx')));

    const unregistered = files.filter((file) => !registeredNames.has(file.replace(/\.(tsx|ts)$/, '')));
    expect(unregistered).toEqual([]);
  });
});
