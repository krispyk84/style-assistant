'use strict';
/**
 * Pure helpers for the Vesture device-QA flows — no dependencies, no
 * Appium/WebdriverIO imports, so they are unit-testable on any machine
 * (`node helpers.test.js`). The flow script (`wardrobe-add-items.js`)
 * requires these and adds the driver calls on top.
 */

const TILE_TESTID_PREFIX = 'closet-tile-';

/** Two-digit padding for date parts. */
function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * The throwaway wardrobe's name. Timestamped to the second so a re-run
 * never collides with a leftover from an earlier run that failed before
 * cleanup (wardrobe names are unique case-insensitively — see
 * `validateWardrobeName` in lib/wardrobes/wardrobe-service.ts, which
 * rejects a duplicate with `A wardrobe called "X" already exists.`).
 * Local time on the machine running the flow (the Mac mini, America/Toronto).
 */
function qaWardrobeName(date = new Date()) {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mm = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `QA Wardrobe ${y}${m}${d}-${hh}${mm}${ss}`;
}

/**
 * Strip the tile testID prefix to recover the closet item id.
 * `closet-tile-<itemId>` -> `<itemId>`; anything else -> null.
 * (The flow taps tiles by testID, then re-uses the recovered ids to
 * prove the same garments land in the wardrobe and survive its deletion.)
 */
function tileIdFromTestId(testId) {
  if (typeof testId !== 'string') return null;
  if (!testId.startsWith(TILE_TESTID_PREFIX)) return null;
  const id = testId.slice(TILE_TESTID_PREFIX.length);
  return id.length > 0 ? id : null;
}

/** Rebuild a tile testID from a closet item id. */
function tileTestId(itemId) {
  return `${TILE_TESTID_PREFIX}${itemId}`;
}

/**
 * Parse the Closet count line ("3 pieces", "1 piece", "268 pieces",
 * "12 of 268 · Tops") to its leading count. Returns null when the text
 * does not start with a number.
 */
function parseCountLine(text) {
  if (typeof text !== 'string') return null;
  const m = text.match(/^(\d+)/);
  return m ? Number(m[1]) : null;
}

/**
 * The bulk commit button's visible label for a given selection count.
 * Deliberately does NOT name the destination wardrobe — the destination
 * is already named once, directly above, by `bulk-mode-destination`
 * ("Adding to <wardrobe>."); repeating it in the button label made the
 * label's length unbounded by the wardrobe name, a real, on-device-found
 * overflow bug (see the Closet bulk-commit button fix).
 */
function commitLabel(count) {
  return `Add ${count} piece${count === 1 ? '' : 's'}`;
}

/** The success toast shown after a bulk commit (closet.tsx handleCommitBulk). */
function toastText(added, wardrobeName) {
  return `Added ${added} piece${added === 1 ? '' : 's'} to ${wardrobeName}.`;
}

/**
 * True for any wardrobe name this flow (or a corrupted variant of its own
 * typing) could have produced: "QA Wardrobe 20261210-140254" as intended,
 * or "QAardrobe 20261210-140254" — a real, observed WDA `setValue` typing
 * glitch that dropped " W" from the intended name on one run. Used only to
 * sweep up a THROWAWAY wardrobe orphaned by a crashed/interrupted prior
 * run — never broad enough to match a real user wardrobe name, since it
 * requires the `YYYYMMDD-HHMMSS` timestamp this flow always generates.
 */
function isThrowawayWardrobeName(name) {
  return typeof name === 'string' && /^QA.*\d{8}-\d{6}$/.test(name.trim());
}

module.exports = {
  TILE_TESTID_PREFIX,
  qaWardrobeName,
  tileIdFromTestId,
  tileTestId,
  parseCountLine,
  commitLabel,
  toastText,
  isThrowawayWardrobeName,
};
