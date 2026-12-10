// Local-first migration: extracted from
// backend/src/modules/closet-fit-check/closet-fit-check.service.ts
// (previously a private, un-exported function) so the on-device port can
// reuse the exact same id-leak scrubbing instead of duplicating it.

/**
 * Removes internal closet identifiers the model may have leaked into prose.
 * Targeted: known ids (exact match), bracketed/parenthesised id-like tokens,
 * inline cuid-style strings (~20+ char alphanumeric), and explicit "id: xxx"
 * patterns. Whitespace and orphan punctuation are tidied afterwards.
 */
export function stripLeakedIdentifiers(input: string, knownIds: string[]): string {
  if (!input) return input;
  let out = input;

  // 1) Strip every known id when it appears anywhere — with or without delimiters.
  for (const id of knownIds) {
    if (!id) continue;
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\s*[\\[(](?:id\\s*[:=]\\s*)?["']?${escaped}["']?[\\])]`, 'gi'), '');
    out = out.replace(new RegExp(`\\s*\\b${escaped}\\b`, 'g'), '');
  }

  // 2) Strip bracketed / parenthesised id-shaped tokens that escaped the loop.
  out = out.replace(/\s*\[(?:id\s*[:=]\s*)?[a-z0-9_-]{8,}\]/gi, '');
  out = out.replace(/\s*\((?:id\s*[:=]\s*)?[a-z0-9_-]{16,}\)/gi, '');

  // 3) Inline cuid / uuid-shaped tokens with no delimiters.
  out = out.replace(/\b(?:c[a-z0-9]{20,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/gi, '');

  // 4) "id: …" leftovers (e.g. "the navy overshirt id: clw0…" with the id already stripped).
  out = out.replace(/\s*\b(?:id|item id)\s*[:=]\s*/gi, '');

  // 5) Tidy double-spaces and orphan punctuation introduced by the strips.
  out = out.replace(/\s+([.,;:!?])/g, '$1');
  out = out.replace(/\(\s*\)/g, '');
  out = out.replace(/\[\s*\]/g, '');
  out = out.replace(/\s{2,}/g, ' ').trim();
  return out;
}
