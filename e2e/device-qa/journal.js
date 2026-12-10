'use strict';
/**
 * Persistent cleanup journal for the device-QA flows — a small JSON file
 * recording every throwaway wardrobe a run has created, so a run that
 * crashes or times out before its own cleanup() still leaves a trail the
 * NEXT run's preflight can recover from (delete leftovers it finds still
 * present), rather than silently accumulating orphaned "QA Wardrobe …"
 * entries in Karim's real closet.
 *
 * Deliberately file-based (not in-memory only): the whole point is to
 * survive the current process dying.
 */
const fs = require('fs');
const path = require('path');

const JOURNAL_PATH = path.join(__dirname, '.qa-journal.json');

function load() {
  try {
    const raw = fs.readFileSync(JOURNAL_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function save(entries) {
  fs.writeFileSync(JOURNAL_PATH, JSON.stringify(entries, null, 2));
}

/** Record that this run created (or is about to create) a throwaway wardrobe. */
function recordCreated(name) {
  const entries = load();
  entries.push({ name, createdAt: new Date().toISOString(), cleanedUp: false });
  save(entries);
}

/** Mark a journaled name as cleaned up (deleted on-device, confirmed). */
function markCleaned(name) {
  const entries = load();
  let changed = false;
  for (const e of entries) {
    if (e.name === name && !e.cleanedUp) {
      e.cleanedUp = true;
      e.cleanedAt = new Date().toISOString();
      changed = true;
    }
  }
  if (changed) save(entries);
}

/** Names journaled as created but never confirmed cleaned up. */
function outstanding() {
  return load()
    .filter((e) => !e.cleanedUp)
    .map((e) => e.name);
}

module.exports = { JOURNAL_PATH, recordCreated, markCleaned, outstanding };
