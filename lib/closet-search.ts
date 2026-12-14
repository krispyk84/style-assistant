import { brandSearchKeys, normalizeBrandKey } from '@/lib/brand-display';
import type { ClosetItem } from '@/types/closet';

export type ClosetSearchResult = {
  item: ClosetItem;
  score: number;
};

function normalize(value: string | null | undefined): string {
  return (value ?? '').toLowerCase().trim();
}

function tokenize(query: string): string[] {
  return normalize(query)
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function scoreToken(haystack: string, token: string): number {
  if (!haystack || !token) return 0;
  const idx = haystack.indexOf(token);
  if (idx < 0) return 0;
  if (idx === 0) return token.length === haystack.length ? 4 : 3;
  const prevChar = haystack[idx - 1];
  if (prevChar === ' ' || prevChar === '-' || prevChar === '/') return 2;
  return 1;
}

// Brand matching tolerates spelling variants (Project Swiss Package 05 —
// #36 code side): besides the raw brand text, a token is matched against
// the brand's normalized keys ("&" read as "and", punctuation/spacing
// dropped, a known misspelling mapped to its canonical brand — see
// lib/brand-display.ts). So "spier" finds a piece stored as "Speir &
// Mackay", and "spier and mackay" finds "Spier & Mackay". The stored brand
// is never modified.
function scoreBrandKeys(keys: string[], token: string): number {
  const tokenKey = normalizeBrandKey(token);
  if (!tokenKey) return 0;
  let best = 0;
  for (const key of keys) {
    const idx = key.indexOf(tokenKey);
    if (idx < 0) continue;
    best = Math.max(best, idx === 0 ? (tokenKey.length === key.length ? 4 : 3) : 1);
  }
  return best;
}

function scoreItem(item: ClosetItem, tokens: string[]): number {
  const brand = normalize(item.brand);
  const brandKeys = brandSearchKeys(item.brand);
  const title = normalize(item.title);
  let total = 0;
  for (const token of tokens) {
    const brandScore = Math.max(scoreToken(brand, token), scoreBrandKeys(brandKeys, token));
    const titleScore = scoreToken(title, token);
    const best = Math.max(brandScore, titleScore);
    if (best === 0) return 0;
    total += best * 2 + brandScore;
  }
  return total;
}

/**
 * Live-search the closet by free-text query against brand + title only.
 * Returns items ordered by best match (brand-prefix > word-boundary > substring > anywhere).
 * Empty query returns [].
 */
export function searchClosetItems(items: ClosetItem[], query: string): ClosetItem[] {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const scored: ClosetSearchResult[] = [];
  for (const item of items) {
    const score = scoreItem(item, tokens);
    if (score > 0) scored.push({ item, score });
  }
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.title.localeCompare(b.item.title);
  });
  return scored.map((entry) => entry.item);
}
