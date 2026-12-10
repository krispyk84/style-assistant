'use strict';
/**
 * Plain-node self-test for helpers.js — no dependencies, no Appium.
 * Run: `node helpers.test.js` (also wired as `npm run test:helpers`).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  TILE_TESTID_PREFIX,
  qaWardrobeName,
  tileIdFromTestId,
  tileTestId,
  parseCountLine,
  commitLabel,
  toastText,
  isThrowawayWardrobeName,
} = require('./helpers');

test('qaWardrobeName is timestamped to the second and unique across seconds', () => {
  const a = qaWardrobeName(new Date(2026, 11, 10, 11, 20, 46));
  assert.equal(a, 'QA Wardrobe 20261210-112046');
  const b = qaWardrobeName(new Date(2026, 11, 10, 11, 20, 47));
  assert.notEqual(a, b);
  // No characters a wardrobe name would reject (validation only requires
  // non-empty + unique); spaces and digits are fine.
  assert.match(a, /^QA Wardrobe \d{8}-\d{6}$/);
});

test('tile testID round-trips through the prefix', () => {
  assert.equal(TILE_TESTID_PREFIX, 'closet-tile-');
  const id = '01K8abc123';
  assert.equal(tileTestId(id), 'closet-tile-01K8abc123');
  assert.equal(tileIdFromTestId('closet-tile-01K8abc123'), '01K8abc123');
  assert.equal(tileIdFromTestId('closet-tile-'), null);
  assert.equal(tileIdFromTestId('other-01K8abc123'), null);
  assert.equal(tileIdFromTestId(null), null);
  assert.equal(tileIdFromTestId(undefined), null);
});

test('parseCountLine reads the leading count', () => {
  assert.equal(parseCountLine('3 pieces'), 3);
  assert.equal(parseCountLine('1 piece'), 1);
  assert.equal(parseCountLine('268 pieces'), 268);
  assert.equal(parseCountLine('12 of 268 · Tops'), 12);
  assert.equal(parseCountLine(''), null);
  assert.equal(parseCountLine('pieces'), null);
  assert.equal(parseCountLine(null), null);
});

test('commit label and toast copy match the app', () => {
  assert.equal(commitLabel(3), 'Add 3 pieces');
  assert.equal(commitLabel(1), 'Add 1 piece');
  assert.equal(commitLabel(0), 'Add 0 pieces');
  assert.equal(toastText(3, 'QA Wardrobe 20261210-112046'), 'Added 3 pieces to QA Wardrobe 20261210-112046.');
  assert.equal(toastText(1, 'Business'), 'Added 1 piece to Business.');
});

test('isThrowawayWardrobeName matches this flow\'s own names, incl. the observed typing-flake variant, never a real wardrobe', () => {
  assert.equal(isThrowawayWardrobeName('QA Wardrobe 20261210-140254'), true);
  // The real, observed WDA setValue flake: " W" dropped from "QA Wardrobe".
  assert.equal(isThrowawayWardrobeName('QAardrobe 20261210-140254'), true);
  assert.equal(isThrowawayWardrobeName('Business'), false);
  assert.equal(isThrowawayWardrobeName('Quarterly Awards Wardrobe'), false);
  assert.equal(isThrowawayWardrobeName(''), false);
  assert.equal(isThrowawayWardrobeName(null), false);
  assert.equal(isThrowawayWardrobeName(undefined), false);
});
