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
const os = require('os');
const net = require('net');
const path = require('path');
const { execFile } = require('child_process');
const { remote } = require('webdriverio');
const {
  qaWardrobeName,
  tileIdFromTestId,
  tileTestId,
  parseCountLine,
  toastText,
  isThrowawayWardrobeName,
  TILE_TESTID_PREFIX,
} = require('./helpers');
const journal = require('./journal');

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

/**
 * `setValue` into a text field, then read the field back and retry if the
 * actual value doesn't match what was typed — a real, observed WDA flake
 * (one run's "QA Wardrobe 20261210-140254" landed as "QAardrobe
 * 20261210-140254", missing " W", confirmed in both the screenshot and
 * failure-page-source.xml — not a locator issue, the stored/displayed
 * name itself was wrong). This does not weaken step 3's assertion; it
 * verifies the INPUT before relying on it, and still fails loudly if the
 * field genuinely won't hold the intended text after retrying.
 */
async function setValueVerified(el, text, { retries = 3 } = {}) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await el.clearValue();
    } catch {
      /* field may not support clear; setValue below still overwrites */
    }
    await el.setValue(text);
    await driver.pause(300); // let the controlled TextInput's own state settle
    let actual = null;
    try {
      actual = await el.getAttribute('value');
    } catch {
      /* ignore */
    }
    if (actual == null || actual === '') {
      try {
        actual = await el.getText();
      } catch {
        actual = null;
      }
    }
    if (actual === text) {
      log(`  typed wardrobe name (verified on attempt ${attempt}/${retries}): ${text}`);
      return;
    }
    log(`  WARNING: typed value ${JSON.stringify(actual)} != intended ${JSON.stringify(text)} (attempt ${attempt}/${retries}) — retrying`);
  }
  throw new Error(
    `The wardrobe-name field would not hold the intended text after ${retries} attempts — last seen value did not match "${text}"; see the screenshot/page-source for the actual on-screen state`,
  );
}

// ── Preflight (mandatory, before any Appium session is attempted) ──────────

function tcpReachable(host, port, timeout = 3000) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const finish = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeout);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

/**
 * Real-device visibility goes through usbmuxd, independently of
 * `devicectl`/`xcodebuild` (which is how `npm run deploy` reaches the
 * phone) — a device can be deploy-reachable over Wi-Fi yet invisible here
 * (the actual, confirmed cause of one run's "Unknown device or simulator
 * UDID" failure). Reuses the xcuitest driver's OWN lister script rather
 * than reimplementing the usbmux protocol.
 */
function usbmuxSeesDevice(udid, timeout = 10000) {
  return new Promise((resolve) => {
    const listerPath = path.join(os.homedir(), '.appium/node_modules/appium-xcuitest-driver/scripts/list-real-devices.mjs');
    if (!fs.existsSync(listerPath)) {
      resolve({ ok: null, raw: `lister script not found at ${listerPath}` });
      return;
    }
    execFile('node', [listerPath], { timeout }, (_err, stdout, stderr) => {
      const out = `${stdout || ''}${stderr || ''}`;
      resolve({ ok: out.includes(udid), raw: out });
    });
  });
}

function execFileText(cmd, args, timeout = 10000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout }, (_err, stdout, stderr) => {
      resolve(`${stdout || ''}${stderr || ''}`.trim());
    });
  });
}

/**
 * Framework/device provenance evidence — recorded on every run (not just
 * on failure), so "which build, which driver, which signing identity, was
 * the device actually trusted/unlocked" is answerable from the report
 * itself rather than reconstructed after the fact from scattered logs.
 */
async function gatherEnvironment() {
  const env = {};

  env.appiumVersion = await execFileText('appium', ['--version']);
  try {
    const driverList = JSON.parse(await execFileText('appium', ['driver', 'list', '--json']));
    env.xcuitestDriverVersion = driverList?.xcuitest?.version || null;
  } catch {
    env.xcuitestDriverVersion = null;
  }
  try {
    env.webdriverioVersion = JSON.parse(fs.readFileSync(path.join(__dirname, 'node_modules/webdriverio/package.json'), 'utf8')).version;
  } catch {
    env.webdriverioVersion = null;
  }
  env.nodeVersion = process.version;
  env.xcodeVersion = (await execFileText('xcodebuild', ['-version'])).split('\n')[0] || null;

  try {
    const details = await execFileText('xcrun', ['devicectl', 'device', 'info', 'details', '--device', DEVICE_UDID], 15000);
    const grab = (key) => {
      const m = details.match(new RegExp(`${key}:\\s*(.+)`));
      return m ? m[1].trim() : null;
    };
    env.deviceDeveloperModeStatus = grab('developerModeStatus');
    env.devicePairingState = grab('pairingState');
    env.deviceOsVersion = grab('osVersionNumber');
    env.deviceBootState = grab('bootState');
  } catch {
    env.deviceDeveloperModeStatus = null;
    env.devicePairingState = null;
  }

  // WDA signing identity — the actual capability values this run passes
  // (not inferred from the Appium log), i.e. what this run asked Appium
  // to sign WebDriverAgent with.
  env.wdaSigning = { xcodeOrgId: XCODE_ORG_ID, xcodeSigningId: 'iPhone Developer' };

  // App-build provenance: the branch/commit this harness itself is
  // running from (what was installed is whatever `npm run deploy` last
  // built from this same checkout — see the deploy step's own
  // `databaseSequenceNumber` output for proof a fresh build landed).
  env.harnessGitHead = await execFileText('git', ['rev-parse', '--short', 'HEAD'], 5000);
  env.harnessGitBranch = await execFileText('git', ['rev-parse', '--abbrev-ref', 'HEAD'], 5000);

  return env;
}

async function preflight() {
  log('--- preflight ---');
  const checks = [];

  const appiumUp = await tcpReachable(APPIUM_HOST, APPIUM_PORT);
  checks.push({ check: 'Appium server reachable', ok: appiumUp, detail: `${APPIUM_HOST}:${APPIUM_PORT}` });
  log(`  ${appiumUp ? 'OK' : 'FAIL'}: Appium server reachable (${APPIUM_HOST}:${APPIUM_PORT})`);

  const usbmux = await usbmuxSeesDevice(DEVICE_UDID);
  checks.push({ check: 'usbmuxd sees device UDID', ok: usbmux.ok, detail: DEVICE_UDID });
  log(`  ${usbmux.ok ? 'OK' : 'FAIL'}: usbmuxd sees device ${DEVICE_UDID}`);
  if (usbmux.ok === false) {
    log('  Connect the iPhone with a data-capable USB cable, unlock it, and accept any Trust prompt.');
  }

  const outstandingWardrobes = journal.outstanding();
  checks.push({ check: 'outstanding journaled throwaway wardrobes', ok: true, detail: outstandingWardrobes });
  if (outstandingWardrobes.length > 0) {
    log(`  NOTE: ${outstandingWardrobes.length} throwaway wardrobe(s) journaled from a prior run — this run's cleanup sweep will also look for them: ${outstandingWardrobes.join(', ')}`);
  } else {
    log('  OK: no outstanding journaled throwaway wardrobes from a prior run');
  }

  const environment = await gatherEnvironment();
  checks.push({ check: 'environment/provenance', ok: true, detail: environment });
  log(`  environment: Appium ${environment.appiumVersion}, xcuitest ${environment.xcuitestDriverVersion}, webdriverio ${environment.webdriverioVersion}, Node ${environment.nodeVersion}, ${environment.xcodeVersion}`);
  log(`  device: developerMode=${environment.deviceDeveloperModeStatus}, pairing=${environment.devicePairingState}, os=${environment.deviceOsVersion}, boot=${environment.deviceBootState}`);
  log(`  WDA signing: xcodeOrgId=${environment.wdaSigning.xcodeOrgId}, xcodeSigningId=${environment.wdaSigning.xcodeSigningId}`);
  log(`  harness provenance: ${environment.harnessGitBranch}@${environment.harnessGitHead}`);

  const hardFail = appiumUp === false || usbmux.ok === false;
  return { checks, environment, hardFail };
}

/**
 * Scan the wardrobe manager sheet for a throwaway wardrobe this harness
 * itself owns and delete it. A name-pattern match alone (isThrowawayWardrobeName)
 * is treated as necessary but NOT sufficient — deletion additionally
 * requires POSITIVE evidence of test-run ownership: the name must appear
 * in this harness's own journal (`.qa-journal.json`), written by
 * `journal.recordCreated()` at the moment THIS code created it. A real
 * user wardrobe can never satisfy both conditions, since it was never
 * journaled by this harness, however its name happens to look.
 */
async function sweepThrowawayWardrobes() {
  const ownedNames = new Set([WARDROBE_NAME, ...journal.outstanding()]);
  const deleted = [];
  const backdrop = byId('bottom-sheet-backdrop');
  if (await backdrop.isExisting()) {
    await backdrop.click();
    await driver.pause(500);
  }
  const cancel = byId('bulk-cancel');
  if (await cancel.isExisting()) {
    await cancel.click();
    await driver.pause(500);
    log('  cancelled out of bulk mode');
  }
  const tab = byLabel('Closet');
  if (await tab.isExisting()) await tab.click();
  await waitVisible(byId('wardrobe-selector'), 10000, 'wardrobe selector (sweep)');
  await byId('wardrobe-selector').click();
  await waitVisible(byId('bottom-sheet-surface'), 10000, 'picker sheet (sweep)');

  const manage = byLabel('Manage wardrobes');
  if (!(await manage.isExisting())) {
    await byId('bottom-sheet-backdrop').click().catch(() => {});
    return deleted;
  }
  await manage.click();
  await waitVisible(byId('bottom-sheet-surface'), 10000, 'manager sheet (sweep)');
  await shot('cleanup-manager-sheet');

  const skippedUnowned = new Set();
  for (let guard = 0; guard < 20; guard += 1) {
    const buttons = await driver.$$('-ios predicate string:type == "XCUIElementTypeButton" AND label BEGINSWITH "Delete "');
    let target = null;
    for (const b of buttons) {
      let label = '';
      try {
        label = (await b.getAttribute('label')) || '';
      } catch {
        /* ignore */
      }
      const name = label.replace(/^Delete /, '');
      if (!isThrowawayWardrobeName(name)) continue;
      // Both conditions required: pattern-shaped AND positively journaled
      // by this harness. Neither one alone is enough — a pattern match
      // with no journal entry is logged and left untouched, never deleted.
      if (ownedNames.has(name)) {
        target = { button: b, name };
        break;
      }
      skippedUnowned.add(name);
    }
    if (!target) break;
    log(`  sweep: deleting leftover throwaway wardrobe ${JSON.stringify(target.name)} (journal-confirmed ownership)`);
    await target.button.click();
    const alertDelete = await waitVisible(byLabel('Delete'), 5000, 'delete confirmation alert (sweep)');
    await alertDelete.click();
    await driver.pause(1000);
    journal.markCleaned(target.name);
    deleted.push(target.name);
  }

  if (skippedUnowned.size > 0) {
    log(`  sweep: left ${skippedUnowned.size} pattern-matching but UN-journaled wardrobe(s) untouched (no positive ownership evidence): ${[...skippedUnowned].join(', ')}`);
  }

  await byId('bottom-sheet-backdrop').click().catch(() => {});
  await driver.pause(500);
  return deleted;
}

// ── Steps ───────────────────────────────────────────────────────────────────

const steps = [];
function step(name, fn) {
  steps.push({ name, fn });
}

/**
 * The first N rendered tile ids, in render order, as a bounded, cheap
 * stand-in for "the full identity set" — scrolling to force-render all
 * 267 tiles on both screens just to diff two 267-item arrays would be
 * slow and brittle. Since both "All my closet" and bulk mode render the
 * SAME underlying list in the SAME sort order, their first N ids must be
 * identical if bulk mode is genuinely sourced from the same inventory —
 * not merely reporting the same total count by coincidence.
 */
async function renderedTileIds() {
  const tiles = await driver.$$(`-ios predicate string:${tilePredicate()}`);
  const ids = [];
  for (const tile of tiles) {
    const testId = await tile.getAttribute('name').catch(() => null);
    const itemId = tileIdFromTestId(testId);
    if (itemId) ids.push(itemId);
  }
  return ids;
}

let allMyClosetBaseline = null;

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
  // Guarantee the baseline captured below is genuinely "All my closet",
  // not whatever scope a previous session left active.
  const alreadyAllCloset = await byTextContains('All my closet');
  if (!(await alreadyAllCloset.isExisting())) {
    await tap(byId('wardrobe-selector'), 'wardrobe selector (switching to All my closet)');
    await waitVisible(byId('bottom-sheet-surface'), 10000, 'wardrobe picker sheet');
    await tap(byLabel('All my closet'), '"All my closet" row');
    await waitGone(byId('bottom-sheet-surface'), 10000, 'picker sheet dismissed');
  }
  const baselineTotal = await waitFor(async () => {
    const n = await countLineValue();
    return n !== null && n > 0 ? n : null;
  }, { timeout: 10000, label: 'All my closet count line > 0' });
  const baselineTileIds = await renderedTileIds();
  allMyClosetBaseline = { total: baselineTotal, firstRenderedIds: baselineTileIds };
  log(`  baseline (All my closet): ${baselineTotal} pieces total, ${baselineTileIds.length} tile ids captured for identity comparison`);
  await shot('closet-tab');
});

step('2. Create the throwaway wardrobe', async () => {
  await tap(byId('wardrobe-selector'), 'wardrobe selector');
  await waitVisible(byId('bottom-sheet-surface'), 10000, 'wardrobe picker sheet');
  await shot('wardrobe-picker');
  // "New wardrobe" expands the inline create row (accessibilityLabel).
  await tap(byLabel('New wardrobe'), '"New wardrobe" row');
  const input = await waitVisible(byId('wardrobe-picker-new-name'), 10000, 'new wardrobe name input');
  await setValueVerified(input, WARDROBE_NAME);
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
  // Journal the created name BEFORE any further mutation, so a crash on a
  // later step still leaves a trail the next run's preflight/cleanup can
  // recover from.
  journal.recordCreated(WARDROBE_NAME);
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
  // inventory size (items.length), not the destination's 0 members. Not
  // just "> 0" — an EXACT match against the "All my closet" baseline
  // captured in step 1, so a bulk pool that happened to be some other
  // non-empty-but-still-wrong subset can't pass by coincidence.
  if (!allMyClosetBaseline) {
    throw new Error('No "All my closet" baseline was captured in step 1 — cannot verify full-inventory identity');
  }
  const total = await waitFor(async () => {
    const n = await countLineValue();
    return n !== null && n > 0 ? n : null;
  }, { timeout: 10000, label: 'bulk count line > 0' });
  log(`  bulk-mode inventory size: ${total} pieces (baseline was ${allMyClosetBaseline.total})`);
  if (total !== allMyClosetBaseline.total) {
    throw new Error(`Bulk-mode count (${total}) does not match the "All my closet" baseline (${allMyClosetBaseline.total}) — bulk mode is not sourcing the full eligible inventory`);
  }
  const tiles = await driver.$$(`-ios predicate string:${tilePredicate()}`);
  log(`  rendered tiles in bulk grid: ${tiles.length}`);
  if (tiles.length < SELECT_COUNT) {
    throw new Error(`Only ${tiles.length} tiles rendered in bulk mode, need ${SELECT_COUNT} — the gallery is not showing the full closet`);
  }
  // Identity, not just count: the first-rendered ids must be the SAME ids
  // (same sort order) as the "All my closet" baseline, not merely the
  // same total arrived at from a different, coincidentally-equal-sized set.
  const bulkTileIds = await renderedTileIds();
  const baselineIds = allMyClosetBaseline.firstRenderedIds;
  const compareLength = Math.min(bulkTileIds.length, baselineIds.length);
  const mismatchIndex = baselineIds.slice(0, compareLength).findIndex((id, i) => id !== bulkTileIds[i]);
  if (mismatchIndex !== -1) {
    throw new Error(
      `Bulk-mode tile identity does not match the "All my closet" baseline at position ${mismatchIndex}: ` +
      `expected ${JSON.stringify(baselineIds[mismatchIndex])}, got ${JSON.stringify(bulkTileIds[mismatchIndex])}`,
    );
  }
  log(`  identity confirmed: first ${compareLength} rendered tile ids match "All my closet" exactly`);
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
 * Delete every throwaway wardrobe present (this run's own, plus any
 * orphaned by an earlier crashed/interrupted run — see
 * sweepThrowawayWardrobes), then prove the garments survived. Never
 * touches any real wardrobe — the pattern match requires this flow's own
 * timestamp shape. Safe to run when no throwaway wardrobe exists (no-op)
 * or when the flow failed midway. Returns the list of names it deleted.
 */
async function cleanup() {
  log('--- cleanup: sweep throwaway wardrobes ---');
  let deleted = [];
  try {
    deleted = await sweepThrowawayWardrobes();
    if (deleted.length > 0) {
      log(`  deleted ${deleted.length} throwaway wardrobe(s): ${deleted.join(', ')}`);
      await shot('cleanup-deleted');
    } else {
      log('  no throwaway wardrobes present — nothing to delete');
    }
    const selectorShowsAll = await byTextContains('All my closet');
    if (!(await selectorShowsAll.isExisting())) {
      log('  WARNING: selector did not return to "All my closet" after cleanup');
    }
    // The garments must still be in the closet — deleting a wardrobe
    // never deletes garments.
    for (const itemId of globalThis.__pickedItemIds || []) {
      const tile = byId(tileTestId(itemId));
      if (!(await tile.isExisting())) {
        log(`  WARNING: garment ${itemId} not visible in All my closet after delete`);
      }
    }
    log('  cleanup done');
  } catch (e) {
    log(`  cleanup hit a problem (needs a human look): ${e.message}`);
    try {
      await shot('cleanup-problem');
    } catch { /* ignore */ }
  }
  return deleted;
}

// ── Main ────────────────────────────────────────────────────────────────────

// Generous for a cold WDA build (the README's own ~2-4 min flow estimate
// plus a couple of minutes of first-run WDA build/sign) — a hard,
// independent wall-clock budget so a stuck run is never mistaken for one
// quietly still in progress, and never hangs unreported.
const FLOW_BUDGET_MS = Number(process.env.QA_FLOW_BUDGET_MS || 8 * 60 * 1000);

async function main() {
  const flowStart = Date.now();
  log(`Device QA: wardrobe-add-items — throwaway wardrobe ${JSON.stringify(WARDROBE_NAME)}`);
  log(`Appium ${APPIUM_HOST}:${APPIUM_PORT} — iPhone ${DEVICE_UDID} — ${BUNDLE_ID}`);

  const pre = await preflight();
  if (pre.hardFail) {
    log('FATAL: preflight failed — not attempting to start a session');
    process.exit(2);
  }

  const heartbeat = setInterval(() => {
    log(`  ...heartbeat: still running, ${Math.round((Date.now() - flowStart) / 1000)}s elapsed (budget ${Math.round(FLOW_BUDGET_MS / 1000)}s)`);
  }, 30000);
  const watchdog = setTimeout(async () => {
    log(`FATAL: watchdog — flow exceeded its ${Math.round(FLOW_BUDGET_MS / 1000)}s budget, forcing exit`);
    try {
      await shot('watchdog-timeout');
    } catch { /* ignore */ }
    try {
      await driver?.deleteSession();
    } catch { /* ignore */ }
    process.exit(124); // distinct from a step FAIL (1) or preflight FAIL (2)
  }, FLOW_BUDGET_MS);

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
  let cleanedUpNames = [];
  try {
    for (const { name, fn } of steps) {
      log(`STEP: ${name}`);
      const stepStart = Date.now();
      try {
        await fn();
        const ms = Date.now() - stepStart;
        results.push({ name, status: 'pass', ms });
        log(`PASS: ${name} (${ms}ms)`);
      } catch (e) {
        const ms = Date.now() - stepStart;
        results.push({ name, status: 'FAIL', error: e.message, ms });
        log(`FAIL: ${name} — ${e.message} (${ms}ms)`);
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
    clearInterval(heartbeat);
    clearTimeout(watchdog);
    cleanedUpNames = await cleanup();
    try {
      await driver.deleteSession();
    } catch { /* ignore */ }
  }

  const thisRunCleaned = cleanedUpNames.includes(WARDROBE_NAME);
  const extraSwept = cleanedUpNames.filter((n) => n !== WARDROBE_NAME);

  log('--- result ---');
  for (const r of results) log(`  ${r.status === 'pass' ? 'PASS' : 'FAIL'}: ${r.name}${r.error ? ` — ${r.error}` : ''}`);
  log(`  screenshots: ${SHOT_DIR}`);
  log(`  throwaway wardrobe: ${JSON.stringify(WARDROBE_NAME)}${thisRunCleaned ? ' (confirmed deleted in cleanup sweep)' : ' (NOT confirmed deleted — check the manager sheet by hand)'}`);
  if (extraSwept.length > 0) {
    log(`  also swept up leftover throwaway wardrobe(s) from earlier runs: ${extraSwept.join(', ')}`);
  }

  const report = {
    runId: RUN_ID,
    wardrobeName: WARDROBE_NAME,
    deviceUdid: DEVICE_UDID,
    bundleId: BUNDLE_ID,
    preflight: pre.checks,
    steps: results,
    cleanupDeleted: cleanedUpNames,
    screenshotDir: SHOT_DIR,
    exitCode: failed ? 1 : 0,
    startedAt: new Date(flowStart).toISOString(),
    finishedAt: new Date().toISOString(),
  };
  try {
    fs.writeFileSync(path.join(SHOT_DIR, 'run-report.json'), JSON.stringify(report, null, 2));
    log(`  report: ${path.relative(process.cwd(), path.join(SHOT_DIR, 'run-report.json'))}`);
  } catch { /* ignore */ }

  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(`Unexpected top-level failure: ${e && e.stack ? e.stack : e}`);
  process.exit(1);
});
