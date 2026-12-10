'use strict';
/**
 * Append-only bug log for the device-QA harness — BUGS.md, in this
 * directory, committed (unlike screenshots/the run journal). Every entry
 * goes in newest-first, right after the ENTRIES marker, so appending
 * never needs to parse section structure.
 *
 * Four kinds of entry:
 *  - FIXED         — a real, confirmed defect, with its fix's commit hash.
 *  - OPEN          — a confirmed defect not yet fixed.
 *  - NEEDS-TRIAGE  — auto-logged the moment a step fails during a run.
 *                    NOT a confirmed product defect — plenty of failures
 *                    are harness/environment issues (a stale WDA session,
 *                    a locked phone, a flow bug), not real bugs. A human
 *                    reviews the referenced screenshot/page-source before
 *                    this becomes OPEN or gets dismissed.
 *  - AI-FLAGGED    — review-screenshots.js's vision-model output: NOT a
 *                    confirmed bug, just something worth a human look.
 */
const fs = require('fs');
const path = require('path');

const LOG_PATH = path.join(__dirname, 'BUGS.md');
const MARKER = '<!-- ENTRIES BELOW — newest first -->';

function ensureLogExists() {
  if (fs.existsSync(LOG_PATH)) return;
  fs.writeFileSync(
    LOG_PATH,
    `# Vesture Device QA — Bug Log\n\n` +
      `Bugs found via the e2e/device-qa Appium/XCUITest harness, tracked here ` +
      `so findings don't just live in chat scrollback. FIXED entries name the ` +
      `commit; AI-FLAGGED entries are a vision-model's opinion from ` +
      `review-screenshots.js and are NOT confirmed bugs until a human checks ` +
      `the referenced screenshot.\n\n${MARKER}\n`,
  );
}

/**
 * @param {{status: 'FIXED'|'OPEN'|'AI-FLAGGED', title: string, body: string}} entry
 */
function appendEntry({ status, title, body }) {
  ensureLogExists();
  const content = fs.readFileSync(LOG_PATH, 'utf8');
  const date = new Date().toISOString().slice(0, 10);
  const block = `\n## [${status}] ${date} — ${title}\n\n${body.trim()}\n`;
  const idx = content.indexOf(MARKER);
  if (idx === -1) {
    fs.appendFileSync(LOG_PATH, block);
    return;
  }
  const insertAt = idx + MARKER.length;
  const updated = content.slice(0, insertAt) + '\n' + block + content.slice(insertAt);
  fs.writeFileSync(LOG_PATH, updated);
}

module.exports = { LOG_PATH, appendEntry };
