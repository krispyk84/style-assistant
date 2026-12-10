'use strict';
/**
 * Sends every screenshot from one device-QA run to an OpenAI vision model
 * ("ChatGPT") for an independent visual-defect check, on top of this
 * harness's own scripted assertions — a scripted check only catches what
 * it was written to look for; a vision model might notice something a
 * human reviewer would (overflow, clipping, a stray UI element, obviously
 * wrong data) that nobody wrote an assertion for.
 *
 * This is advisory, not authoritative: a flagged screenshot is logged to
 * BUGS.md as AI-FLAGGED, never as a confirmed bug — a human (or a
 * follow-up scripted assertion) still has to confirm it before it's
 * treated as real. Likewise, the absence of a flag is not proof of
 * correctness; it only means this one vision pass didn't notice anything.
 *
 * Usage:
 *   node review-screenshots.js [run-id]
 *   node review-screenshots.js                 # defaults to the most
 *                                               # recently modified run
 *                                               # folder under screenshots/
 *
 * Requires OPENAI_API_KEY in the environment. Model defaults to
 * gpt-4o-mini (vision-capable, cost-efficient for a QA advisory pass);
 * override with QA_REVIEW_MODEL.
 */
const fs = require('fs');
const path = require('path');
const bugLog = require('./bug-log');

const SCREENSHOTS_DIR = path.join(__dirname, 'screenshots');
const MODEL = process.env.QA_REVIEW_MODEL || 'gpt-4o-mini';
const API_KEY = process.env.OPENAI_API_KEY;

const PROMPT = `You are reviewing a screenshot captured during automated QA testing of an iOS app called Vesture (a personal style/wardrobe app). Look carefully for VISUAL defects only — not whether the feature is a good idea, just whether the screen renders correctly:
- Clipped, cut-off, or overflowing text or controls (especially near screen edges)
- Overlapping elements that shouldn't overlap
- Obviously broken layout (misaligned rows, wrong spacing, elements stacked wrong)
- Rendering glitches (missing images, broken icons, garbled text)
- Anything on screen that looks like test/debug artifact text or an unlabeled/stray UI element

Do NOT comment on the app's design choices, color scheme, or content/copy unless it's actually broken (e.g. literally cut off).

Respond in EXACTLY this format, nothing else:
- If there are no visual defects: a single line reading "NO DEFECTS FOUND"
- If there are one or more: one line per defect, each starting with "DEFECT: " followed by a precise description including where on screen it is.`;

function latestRunDir() {
  const runs = fs
    .readdirSync(SCREENSHOTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => ({ name: d.name, mtime: fs.statSync(path.join(SCREENSHOTS_DIR, d.name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  if (runs.length === 0) throw new Error(`No run folders found under ${SCREENSHOTS_DIR}`);
  return runs[0].name;
}

async function reviewImage(filePath) {
  const base64 = fs.readFileSync(filePath).toString('base64');
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 500,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: PROMPT },
            { type: 'image_url', image_url: { url: `data:image/png;base64,${base64}` } },
          ],
        },
      ],
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`OpenAI API ${res.status}: ${text.slice(0, 300)}`);
  }
  const json = await res.json();
  const text = json?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Error(`Unexpected response shape: ${JSON.stringify(json).slice(0, 300)}`);
  }
  return text.trim();
}

async function main() {
  if (!API_KEY) {
    console.error('FATAL: OPENAI_API_KEY is not set in the environment.');
    process.exit(2);
  }
  const runId = process.argv[2] || latestRunDir();
  const runDir = path.join(SCREENSHOTS_DIR, runId);
  if (!fs.existsSync(runDir)) {
    console.error(`FATAL: no such run folder: ${runDir}`);
    process.exit(2);
  }
  const files = fs
    .readdirSync(runDir)
    .filter((f) => f.toLowerCase().endsWith('.png'))
    .sort();
  if (files.length === 0) {
    console.log(`No .png screenshots found in ${runDir}`);
    return;
  }
  console.log(`Reviewing ${files.length} screenshot(s) from run ${runId} with ${MODEL}...`);

  let flaggedCount = 0;
  for (const file of files) {
    const filePath = path.join(runDir, file);
    process.stdout.write(`  ${file} ... `);
    let verdict;
    try {
      verdict = await reviewImage(filePath);
    } catch (e) {
      console.log(`ERROR (${e.message})`);
      continue;
    }
    if (verdict === 'NO DEFECTS FOUND' || verdict.toUpperCase().startsWith('NO DEFECTS')) {
      console.log('no defects found');
      continue;
    }
    flaggedCount += 1;
    console.log('FLAGGED');
    console.log(
      verdict
        .split('\n')
        .map((l) => `      ${l}`)
        .join('\n'),
    );
    bugLog.appendEntry({
      status: 'AI-FLAGGED',
      title: `Vision review flagged ${file} (run ${runId})`,
      body:
        `**Screenshot**: \`screenshots/${runId}/${file}\`\n\n` +
        `**Model**: ${MODEL}\n\n` +
        `**Findings**:\n${verdict}\n\n` +
        `NOT confirmed — this is a vision model's opinion, not a reproduced bug. ` +
        `Open the screenshot and check before treating this as real.`,
    });
  }

  console.log(`\nDone. ${flaggedCount} of ${files.length} screenshot(s) flagged for human review.`);
  if (flaggedCount > 0) console.log(`See ${bugLog.LOG_PATH}`);
}

main().catch((e) => {
  console.error(`Unexpected failure: ${e && e.stack ? e.stack : e}`);
  process.exit(1);
});
