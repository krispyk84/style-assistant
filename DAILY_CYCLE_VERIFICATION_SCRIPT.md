# Daily Cycle — Skydive Verification Script

Covers Project Rotation's wear-confirmation + next-morning follow-up package (build 14, revision to be confirmed in the completion report). Read-only inspection first; every mutating step is called out explicitly and should only be done once you're ready to create real wear/care history on Karim's own device.

## Part A — Read-only visual inspection (no data changes)

1. Open **Week**. For today's planned day (if one exists), confirm:
   - "Did you wear this?" appears in Swiss Vermilion, directly beneath the outfit title/tier/weather line — not inside the ellipsis (⋯) menu.
   - A future planned day shows no such action.
   - An unplanned day shows no such action.
2. Tap the ellipsis (⋯) menu on a planned day — confirm "I wore this differently…" is gone (folded into the new inline action) and the remaining items (View outfit, Change outfit, Move to another day, Save/Remove) are unchanged.
3. If Home shows a morning reminder sheet, inspect it without tapping Yes/No:
   - Yesterday's date, the outfit's illustration, its title, and "Did you wear this yesterday?" are all present.
   - Three actions: "Yes, I wore it", "No, I didn't", "Not now".
   - Dismiss with the backdrop or drag — confirm nothing changed in Week (still shows "Did you wear this?" for that day, not a resolved status).

## Part B — Mutating steps (creates real wear/care history — do these only when ready)

4. On today's planned day, tap "Did you wear this?" → choose **"Yes, but something was different"** (or "Yes, exactly as planned" if offered) → in the checklist, confirm the heading reads "What did you wear?", the supporting line reads "Confirm the pieces you wore.", and the button reads "Log outfit". Uncheck one piece, tap "Log outfit".
   - Expect a toast: "Outfit logged" or "Outfit logged · N pieces need care".
   - If the toast offers "Open Care", tap it and confirm the Care Dashboard reflects the new task.
   - Back in Week, the day now shows a discreet "Worn" status (not the prompt).
5. Tap "Worn" → confirm a small sheet offers "Edit what you wore" and "Mark as not worn instead". Tap "Edit what you wore" → confirm the checklist reopens with what you ACTUALLY logged in step 4 (not the original full plan).
6. Pick a different planned day and tap "Did you wear this?" → choose **"No, I didn't wear this"**. Confirm:
   - The day shows "Not worn" (plan itself is still visible, not removed).
   - No Care Dashboard task was created from this.
   - Tapping "Not worn" offers "I did wear this after all", which opens the checklist.
7. If a morning reminder sheet is showing for yesterday: tap **"Yes, I wore it"** → confirm it opens the same checklist, prefilled with yesterday's plan, and logging it correctly shows up against *yesterday's* date (not today's) once you check Week.
8. On a separate occasion, dismiss the morning sheet with **"Not now"** → confirm it does not reappear again that same morning (relaunch the app once to check), but Week's own inline "Did you wear this?" for that day is still there and usable manually.

## What NOT to do during this pass

- Don't test the 7 AM eligibility boundary by changing the device clock — just note whether the sheet appeared naturally this morning.
- Don't need to test month/year/DST boundaries by hand — those are covered by automated tests against fixed dates, not something to reproduce live.
