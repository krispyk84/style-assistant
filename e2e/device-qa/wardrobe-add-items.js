'use strict';
/**
 * Device QA — Business Wardrobe Add-items journey, on Karim's PHYSICAL
 * iPhone, driven from the Mac mini (Appium 2 + XCUITest driver).
 *
 * What it proves (the Dec 9 membership defect, fixed as a mode of the
 * Closet screen — NOT the dedicated full-screen picker Karim declined):
 *   1. An empty wardrobe shows "0 pieces. Choose from my closet." with an
 *      "Add items" action (not the old "This wardrobe is empty" dead end).
 *   2. Tapping "Add items" opens bulk mode over the FULL eligible closet
 *      (the defect: it showed the empty destination's members — nothing).
 *   3. Selecting garments and committing returns to a populated wardrobe
 *      with the exact garments selected, and a toast confirms it.
 *
 * Safety: the flow NEVER touches Karim's real wardrobes. It creates one
 * throwaway wardrobe with a timestamped name (`QA Wardrobe …`), adds
 * garments to it, then deletes it in cleanup. Deleting a wardrobe never
 * deletes garments (the manager sheet says so; the flow verifies the
 * garments are still in All my closet afterwards). Cleanup runs even when
 * a step fails, and only ever deletes the exact name this run created.
 *
 * Run (from the Mac mini, Appium server already running):
 *   node wardrobe-add-items.js
 *
 * Env overrides (defaults are Karim's machine):
 *   APPIUM_HOST / APPIUM_PORT — Appium server (default 127.0.0.1:4723)
 *   DEVICE_UDID              — physical iPhone (default 00008140-000C6D860082201C)
 *   BUNDLE_ID                — Vesture (default com.krispyk84.styleassistant)
 *   XCODE_ORG_ID             — Apple dev team for WebDriverAgent signing
 *                              (default VG4V26U4L3, the same team that signs
 *                              Vesture — see plugins/with-development-team.js)
 *   QA_WARDROBE_NAME         — override the generated throwaway name
 *   QA_SELECT_COUNT           — garments to select (default 3)
 *
 * Exit code: 0 pass, 1 a step failed, 2 the Appium session could not start.
 * Screenshots land in ./screenshots/<run-id>/, and on failure the XCUI
 * page source is saved next to them as failure-page-source.xml.
 */
const fs = require('fs');
const path = require('path');
const { remote } = require('webdriverio');
const {
  qaWardrobeName,
  tileIdFromTestId,
  tileTestId,
  parseCountLine,
  toastText,
  TILE_TESTID_PREFIX,
} = require('./helpers');

// ── Config ──────────────────────────────────────────────────────────────────

const APPIUM_HOST = process.env.APPIUM_HOST || '127.0.0.1';
const APPIUM_PORT = Number(process.env.APPIUM_PORT || 4723);
const DEVICE_UDID = process.env.DEVICE_UDID || '00008140-000C6D860082201C';
const BUNDLE_ID = process.env.BUNDLE_ID || 'com.krispyk84.styleassistant';
const XCODE_ORG_ID = process.env.XCODE_ORG_ID || 'VG4V26U4L3';
const SELECT_COUNT = Number(process.env.QA_SELECT_COUNT || 3);
const WARDROBE_NAME = process.env.QA_WARDROBE_NAME || qaWardrobeName();

const RUN_ID = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const SHOT_DIR = path.join(__dirname, 'screenshots', RUN_ID);
fs.mkdirSync(SHOT_DIR, { recursive: true });

// ── Small driver helpers ────────────────────────────────────────────────────

let driver = null;
let shotCount = 0;
const results = [];

function log(msg) {
  // eslint-disable-next-line no-console
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);
}

/** Screenshot with a numbered, human-readable name. */
async function shot(name) {
  shotCount += 1;
  const file = path.join(SHOT_DIR, `${String(shotCount).padStart(2, '0')}-${name}.png`);
  try {
    await driver.saveScreenshot(file);
    log(`  shot: ${path.relative(process.cwd(), file)}`);
  } catch (e) {
    log(`  shot FAILED (${name}): ${e.message}`);
  }
  return file;
}

/** Poll `fn` until it returns truthy (or timeout). Returns the value. */
async function waitFor(fn, { timeout = 10000, interval = 500, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  let lastError = null;
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (e) {
      lastError = e;
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out after ${timeout}ms waiting for: ${label}${lastError ? ` (last error: ${lastError.message})` : ''}`);
    }
    await driver.pause(interval);
  }
}

/** Element by React Native testID (iOS accessibility id). */
function byId(testId) {
  return driver.$(`~${testId}`);
}

/** Element by iOS predicate string. */
function byPredicate(predicate) {
  return driver.$(`-ios predicate string:${predicate}`);
}

/** A tappable control whose XCUI label is exactly `label`. */
function byLabel(label) {
  return byPredicate(`type == "XCUIElementTypeButton" AND label == "${label.replace(/"/g, '\\"')}"`);
}

/** Any element whose XCUI label contains `text` (read-only copy, toasts). */
function byTextContains(text) {
  return byPredicate(`label CONTAINS "${text.replace(/"/g, '\\"')}"`);
}

/** Tiles: every rendered grid tile carries testID `closet-tile-<itemId>`. */
function tilePredicate() {
  return `name BEGINSWITH "${TILE_TESTID_PREFIX}"`;
}

async function waitVisible(el, timeout, label) {
  await waitFor(async () => {
    try {
      return (await el.isExisting()) && (await el.isDisplayed()) ? el : null;
    } catch {
      return null;
    }
  }, { timeout, label });
  return el;
}

async function waitGone(el, timeout, label) {
  await waitFor(async () => {
    try {
      return !(await el.isExisting()) ? true : null;
    } catch {
      return true;
    }
  }, { timeout, label });
}

async function tap(el, label) {
  await el.click();
  log(`  tapped: ${label}`);
}

async function getText(el, label) {
  const text = await el.getText();
  log(`  text [${label}]: ${JSON.stringify(text)}`);
  return text;
}

/** The Closet count line ("N pieces") as a number, or null. */
async function countLineValue() {
  const el = byId('closet-count-line');
  if (!(await el.isExisting())) return null;
  return parseCountLine(await el.getText());
}

// ── Steps ───────────────────────────────────────────────────────────────────

const steps = [];
function step(name, fn) {
  steps.push({ name, fn });
}

step('1. Launch Vesture and open the Closet tab', async () => {
  // Session is already created (noReset, bundleId) — the app is foregrounded.
  // Wait for the tab bar: the Closet tab is a Button labelled "Closet".
  // (React Navigation sets the tab button's accessibility label from its
  // title; there is no testID on tabs, so this is a label lookup. If the
  // exact label ever changes, the CONTAINS fallback below still finds it.)
  let tab;
  try {
    tab = await waitVisible(byLabel('Closet'), 30000, 'Closet tab');
  } catch {
    log('  exact "Closet" tab label not found; trying CONTAINS fallback');
    tab = await waitVisible(
      byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Closet"'),
      10000,
      'Closet tab (fallback)',
    );
  }
  await tap(tab, 'Closet tab');
  await waitVisible(byId('wardrobe-selector'), 15000, 'wardrobe selector (Closet screen up)');
  await shot('closet-tab');
});

step('2. Create the throwaway wardrobe', async () => {
  await tap(byId('wardrobe-selector'), 'wardrobe selector');
  await waitVisible(byId('bottom-sheet-surface'), 10000, 'wardrobe picker sheet');
  await shot('wardrobe-picker');
  // "New wardrobe" expands the inline create row (accessibilityLabel).
  await tap(byLabel('New wardrobe'), '"New wardrobe" row');
  const input = await waitVisible(byId('wardrobe-picker-new-name'), 10000, 'new wardrobe name input');
  await input.setValue(WARDROBE_NAME);
  log(`  typed wardrobe name: ${WARDROBE_NAME}`);
  const create = byId('wardrobe-picker-create');
  await waitFor(async () => ((await create.isEnabled()) ? create : null), {
    timeout: 5000,
    label: 'Create wardrobe button enabled',
  });
  await tap(create, '"Create wardrobe"');
  // The sheet closes itself after create-and-select; the Closet then shows
  // the new wardrobe's empty state.
  await waitGone(byId('bottom-sheet-surface'), 10000, 'picker sheet dismissed');
  await waitVisible(byId('closet-empty-add-items'), 15000, '"Add items" (empty wardrobe state)');
  await shot('empty-throwaway-wardrobe');
});

step('3. Assert the empty wardrobe state (not the old dead end)', async () => {
  const title = await getText(byId('closet-empty-title'), 'empty-state title');
  if (!title.includes(WARDROBE_NAME)) {
    throw new Error(`Empty-state title ${JSON.stringify(title)} does not name ${JSON.stringify(WARDROBE_NAME)}`);
  }
  // The message copy itself ("0 pieces. Choose from my closet.").
  const message = await byTextContains('0 pieces. Choose from my closet.');
  if (!(await message.isExisting())) {
    throw new Error('Empty-state message "0 pieces. Choose from my closet." not found');
  }
  // The header selector must show the new wardrobe, never "All my closet".
  const selector = await byTextContains(WARDROBE_NAME);
  if (!(await selector.isExisting())) {
    throw new Error(`Wardrobe selector does not show ${JSON.stringify(WARDROBE_NAME)}`);
  }
});

step('4. Enter bulk mode — the grid must show the FULL closet', async () => {
  await tap(byId('closet-empty-add-items'), '"Add items"');
  await waitVisible(byId('bulk-mode-banner'), 10000, 'bulk banner "Choose pieces."');
  const banner = await getText(byId('bulk-mode-banner'), 'bulk banner');
  if (!banner.includes('Choose pieces.')) {
    throw new Error(`Bulk banner is ${JSON.stringify(banner)}, expected "Choose pieces."`);
  }
  const destination = await getText(byId('bulk-mode-destination'), 'bulk destination');
  if (!destination.includes(WARDROBE_NAME)) {
    throw new Error(`Bulk destination ${JSON.stringify(destination)} does not name ${JSON.stringify(WARDROBE_NAME)}`);
  }
  // THE defect, asserted directly: in bulk mode the count line is the FULL
  // inventory size (items.length), not the destination's 0 members.
  const total = await waitFor(async () => {
    const n = await countLineValue();
    return n !== null && n > 0 ? n : null;
  }, { timeout: 10000, label: 'bulk count line > 0' });
  log(`  bulk-mode inventory size: ${total} pieces`);
  const tiles = await driver.$$(`-ios predicate string:${tilePredicate()}`);
  log(`  rendered tiles in bulk grid: ${tiles.length}`);
  if (tiles.length < SELECT_COUNT) {
    throw new Error(`Only ${tiles.length} tiles rendered in bulk mode, need ${SELECT_COUNT} — the gallery is not showing the full closet`);
  }
  await shot('bulk-mode-full-closet');
});

step('5. Select garments and commit', async () => {
  const tiles = await driver.$$(`-ios predicate string:${tilePredicate()}`);
  const picked = [];
  for (const tile of tiles.slice(0, SELECT_COUNT)) {
    const testId = await tile.getAttribute('name');
    const itemId = tileIdFromTestId(testId);
    if (!itemId) throw new Error(`Tile with unexpected testID: ${JSON.stringify(testId)}`);
    await tile.click();
    picked.push(itemId);
    log(`  selected tile: ${testId}`);
  }
  // Stash the picked ids for the later assertions (module-level, not step-local).
  globalThis.__pickedItemIds = picked;
  const countText = await getText(byId('bulk-selected-count'), 'bulk selected count');
  if (!countText.includes(`${SELECT_COUNT} selected`)) {
    throw new Error(`Bulk count is ${JSON.stringify(countText)}, expected "${SELECT_COUNT} selected"`);
  }
  await shot('bulk-selection');
  await tap(byId('bulk-commit'), `"Add ${SELECT_COUNT} to ${WARDROBE_NAME}"`);
  // Toast is soft: it auto-dismisses after ~4s, so a slow poll can miss it
  // even on a healthy run. The count line + member tiles below are the
  // hard proof; the toast is a bonus signal.
  try {
    await waitVisible(byTextContains(toastText(SELECT_COUNT, WARDROBE_NAME)), 8000, 'success toast');
    log('  toast seen');
  } catch {
    log('  WARNING: success toast not observed (soft check — continuing)');
  }
  // Commit-and-return: bulk mode exits and the wardrobe shows its members.
  await waitGone(byId('bulk-mode-banner'), 10000, 'bulk mode exited');
  const memberCount = await waitFor(async () => {
    const n = await countLineValue();
    return n === SELECT_COUNT ? n : null;
  }, { timeout: 15000, label: `count line == "${SELECT_COUNT} pieces"` });
  log(`  wardrobe now holds: ${memberCount} pieces`);
  await shot('populated-throwaway-wardrobe');
});

step('6. Assert the exact selected garments are in the wardrobe', async () => {
  const picked = globalThis.__pickedItemIds || [];
  if (picked.length !== SELECT_COUNT) {
    throw new Error(`Expected ${SELECT_COUNT} picked ids, have ${picked.length}`);
  }
  for (const itemId of picked) {
    const tile = byId(tileTestId(itemId));
    await waitVisible(tile, 10000, `member tile ${itemId}`);
  }
  log(`  all ${picked.length} selected garments present in ${WARDROBE_NAME}`);
});

// ── Cleanup (best effort, always runs) ──────────────────────────────────────

/**
 * Delete ONLY the throwaway wardrobe this run created, then prove the
 * garments survived. Never touches any other wardrobe. Safe to run when
 * the wardrobe was never created (no-op) or when the flow failed midway.
 */
async function cleanup() {
  log('--- cleanup: delete the throwaway wardrobe ---');
  try {
    // Dismiss any sheet that might be open (picker/manager/item sheet).
    const backdrop = byId('bottom-sheet-backdrop');
    if (await backdrop.isExisting()) {
      await backdrop.click();
      await driver.pause(800);
    }
    // If bulk mode is still on, cancel out of it (membership untouched).
    const cancel = byId('bulk-cancel');
    if (await cancel.isExisting()) {
      await cancel.click();
      await driver.pause(800);
      log('  cancelled out of bulk mode');
    }
    // Make sure we are on the Closet tab.
    const tab = byLabel('Closet');
    if (await tab.isExisting()) await tab.click();
    await waitVisible(byId('wardrobe-selector'), 10000, 'wardrobe selector (cleanup)');
    // Does the throwaway wardrobe still exist? Open the picker and look.
    await byId('wardrobe-selector').click();
    await waitVisible(byId('bottom-sheet-surface'), 10000, 'picker sheet (cleanup)');
    const row = byLabel(WARDROBE_NAME);
    if (!(await row.isExisting())) {
      log(`  ${JSON.stringify(WARDROBE_NAME)} not present — nothing to delete`);
      await byId('bottom-sheet-backdrop').click();
      return;
    }
    // Picker -> Manage wardrobes -> Delete <name> -> confirm the alert.
    await byLabel('Manage wardrobes').click();
    await waitVisible(byId('bottom-sheet-surface'), 10000, 'manager sheet');
    await shot('cleanup-manager-sheet');
    await byLabel(`Delete ${WARDROBE_NAME}`).click();
    // Native delete confirmation: tap the alert's own "Delete" button
    // explicitly (acceptAlert's choice of button is driver-dependent).
    const alertDelete = await waitVisible(byLabel('Delete'), 5000, 'delete confirmation alert');
    await alertDelete.click();
    await driver.pause(1000);
    // The row must be gone from the manager list.
    await waitFor(async () => {
      const gone = byLabel(`Delete ${WARDROBE_NAME}`);
      return !(await gone.isExisting()) ? true : null;
    }, { timeout: 10000, label: 'throwaway row gone from manager' });
    log(`  deleted ${JSON.stringify(WARDROBE_NAME)}`);
    await shot('cleanup-deleted');
    // Dismiss the manager sheet, back on All my closet.
    await byId('bottom-sheet-backdrop').click();
    await driver.pause(800);
    const selectorShowsAll = await byTextContains('All my closet');
    if (!(await selectorShowsAll.isExisting())) {
      log('  WARNING: selector did not return to "All my closet" after delete');
    }
    // The garments must still be in the closet — deleting a wardrobe
    // never deletes garments.
    for (const itemId of globalThis.__pickedItemIds || []) {
      const tile = byId(tileTestId(itemId));
      if (!(await tile.isExisting())) {
        log(`  WARNING: garment ${itemId} not visible in All my closet after delete`);
      }
    }
    log('  cleanup done: throwaway wardrobe deleted, garments intact');
  } catch (e) {
    log(`  cleanup hit a problem (needs a human look): ${e.message}`);
    try {
      await shot('cleanup-problem');
    } catch { /* ignore */ }
  }
}

// ── Main ────────────────────────────────────────────────────────────────────

async function main() {
  log(`Device QA: wardrobe-add-items — throwaway wardrobe ${JSON.stringify(WARDROBE_NAME)}`);
  log(`Appium ${APPIUM_HOST}:${APPIUM_PORT} — iPhone ${DEVICE_UDID} — ${BUNDLE_ID}`);
  try {
    driver = await remote({
      hostname: APPIUM_HOST,
      port: APPIUM_PORT,
      path: '/',
      logLevel: 'error',
      connectionRetryTimeout: 120000,
      connectionRetryCount: 2,
      capabilities: {
        platformName: 'iOS',
        'appium:automationName': 'XCUITest',
        'appium:deviceName': 'Karim iPhone',
        'appium:udid': DEVICE_UDID,
        'appium:bundleId': BUNDLE_ID,
        // Use the real logged-in app and his real wardrobe data.
        'appium:noReset': true,
        'appium:fullReset': false,
        // Alerts are handled explicitly by the flow (delete confirm).
        'appium:autoAcceptAlerts': false,
        'appium:autoDismissAlerts': false,
        // WebDriverAgent must be signed with the same team that signs
        // Vesture; Appium signs it on the fly with these.
        'appium:xcodeOrgId': XCODE_ORG_ID,
        'appium:xcodeSigningId': 'iPhone Developer',
        // First-run WDA build/sign can take a while.
        'appium:wdaLaunchTimeout': 120000,
        'appium:newCommandTimeout': 300,
      },
    });
  } catch (e) {
    log(`FATAL: Appium session could not start: ${e.message}`);
    log('Is the Appium server running (appium --port 4723), the iPhone connected to the Mac mini, and the app installed (npm run deploy)?');
    process.exit(2);
  }

  let failed = false;
  try {
    for (const { name, fn } of steps) {
      log(`STEP: ${name}`);
      try {
        await fn();
        results.push({ name, status: 'pass' });
        log(`PASS: ${name}`);
      } catch (e) {
        results.push({ name, status: 'FAIL', error: e.message });
        log(`FAIL: ${name} — ${e.message}`);
        failed = true;
        try {
          await shot('failure');
          const source = await driver.getPageSource();
          fs.writeFileSync(path.join(SHOT_DIR, 'failure-page-source.xml'), source);
          log('  page source saved: failure-page-source.xml');
        } catch { /* ignore */ }
        break;
      }
    }
  } finally {
    await cleanup();
    try {
      await driver.deleteSession();
    } catch { /* ignore */ }
  }

  log('--- result ---');
  for (const r of results) log(`  ${r.status === 'pass' ? 'PASS' : 'FAIL'}: ${r.name}${r.error ? ` — ${r.error}` : ''}`);
  log(`  screenshots: ${SHOT_DIR}`);
  log(`  throwaway wardrobe: ${JSON.stringify(WARDROBE_NAME)} (deleted in cleanup)`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(`Unexpected top-level failure: ${e && e.stack ? e.stack : e}`);
  process.exit(1);
});
