# Vesture device QA — Appium + XCUITest on the physical iPhone

Automated UI testing of the Vesture iOS app on Karim's **physical iPhone**,
driven from the Mac mini (the only machine with Xcode + iPhone access).
Free and open source throughout: Appium 2 + the XCUITest driver +
WebdriverIO. No cloud device farm, no paid service.

Maestro is deliberately **not** used: its iOS support is simulators only —
physical iPhones are not supported. Appium's XCUITest driver is the
established path for real devices.

## What the flow proves

`wardrobe-add-items.js` replays Karim's exact Dec 9 journey, which the
Collections membership defect broke and the Closet-screen-mode fix
repaired:

1. Create a throwaway wardrobe (`QA Wardrobe <timestamp>`) from the Closet.
2. Its empty state reads "0 pieces. Choose from my closet." with an
   "Add items" action.
3. "Add items" opens bulk mode over the **full** eligible closet (the
   defect showed the empty destination's members — nothing).
4. Select 3 garments, commit, return to a populated wardrobe holding
   exactly those 3 garments.
5. Cleanup deletes the throwaway wardrobe and proves the 3 garments are
   still in All my closet (deleting a wardrobe never deletes garments).

The flow never touches Karim's real wardrobes. The only wardrobe it
creates or deletes is the timestamped one it generated itself, and
cleanup runs even when a step fails.

## Run it (Mac mini)

```sh
# 1. Appium server + XCUITest driver (one-time setup)
npm install -g appium@2
appium driver install xcuitest

# 2. Flow dependencies (standalone package — not part of the app)
cd e2e/device-qa
npm install

# 3. Deploy the app to the iPhone first (repo root)
cd ../..
npm run deploy

# 4. Start the Appium server (own terminal, leave running)
appium --port 4723

# 5. Run the flow (another terminal, from e2e/device-qa)
node wardrobe-add-items.js
```

Exit code: `0` pass, `1` a step failed, `2` the Appium session could not
start. Screenshots land in `e2e/device-qa/screenshots/<run-id>/`; on
failure the XCUI page source is saved next to them as
`failure-page-source.xml` — that file is the first thing to read when a
locator misses.

Env overrides: `APPIUM_HOST` / `APPIUM_PORT` (default 127.0.0.1:4723),
`DEVICE_UDID` (default `00008140-000C6D860082201C`),
`BUNDLE_ID` (default `com.krispyk84.styleassistant`),
`XCODE_ORG_ID` (default `VG4V26U4L3`),
`QA_WARDROBE_NAME`, `QA_SELECT_COUNT` (default 3).

## Locator map (what the flow finds, and where it comes from)

| Element | Locator | Source in the app |
|---|---|---|
| Closet tab | predicate `type == Button AND label == "Closet"` | tab title in `app/(app)/_layout.tsx` (no testID on tabs) |
| Wardrobe selector row | `~wardrobe-selector` | `components/closet/WardrobeSelector.tsx` |
| Picker / manager sheet | `~bottom-sheet-surface` | `components/ui/bottom-sheet-modal.tsx` |
| Sheet backdrop (dismiss) | `~bottom-sheet-backdrop` | same |
| "New wardrobe" row | label `"New wardrobe"` | `WardrobePickerSheet.tsx` |
| New-name input | `~wardrobe-picker-new-name` | same |
| "Create wardrobe" | `~wardrobe-picker-create` | same |
| Wardrobe row (by name) | label `"<name>"` | picker row `accessibilityLabel` |
| Empty-state title | `~closet-empty-title` | `ClosetScreenView.tsx` via `EmptyState` |
| "Add items" | `~closet-empty-add-items` | same |
| Bulk banner | `~bulk-mode-banner` ("Choose pieces.") | `ClosetScreenView.tsx` |
| Bulk destination | `~bulk-mode-destination` ("Adding to …") | same |
| Count line | `~closet-count-line` ("N pieces") | same |
| Grid tile | `~closet-tile-<itemId>` | `components/closet/ClosetGrid.tsx` |
| Selected count | `~bulk-selected-count` ("N selected") | `ClosetScreenView.tsx` |
| Commit | `~bulk-commit` ("Add N to …") | same |
| Cancel (bulk) | `~bulk-cancel` | same |
| "Select all" | `~bulk-select-all` | same (not used by this flow) |
| "Manage wardrobes" row | label `"Manage wardrobes"` | `WardrobePickerSheet.tsx` |
| Delete button | label `"Delete <name>"` | `WardrobeManagerSheet.tsx` |
| Delete confirm | label `"Delete"` (alert button) | native iOS alert |

Rules of thumb used throughout: `testID` → Appium accessibility id
(`~…`); `accessibilityLabel` → XCUI `label` (predicate). The toast
("Added N pieces to …") has no testID and auto-dismisses after ~4 s, so
the flow treats it as a soft check — the count line and the member tiles
are the hard proof.

## Prerequisites / known gotchas

- **iPhone connected to the Mac mini** (USB or same Wi-Fi) and unlocked;
  the deploy already requires this, the flow needs it too.
- **WebDriverAgent signing.** Appium signs its WebDriverAgent with
  `xcodeOrgId` (`VG4V26U4L3`, the team that already signs Vesture —
  `plugins/with-development-team.js`) and `iPhone Developer`. First run
  builds/signs WDA, which can take a couple of minutes (`wdaLaunchTimeout`
  is 120 s). If WDA install fails, check the Xcode version supports the
  phone's iOS, and that the team has a valid development certificate.
- **Trust.** The phone must trust the developer certificate (Settings →
  General → VPN & Device Management). It already trusts it for Vesture
  itself; WDA uses the same team, so this is normally already done.
- **No reset.** The flow launches the installed app with `noReset: true`,
  so it uses Karim's real logged-in session and real wardrobe. Do not run
  it against a fresh install (no closet data) — step 4 asserts a
  non-empty inventory.
- **Alerts.** The flow handles the delete-confirmation alert explicitly
  (`autoAcceptAlerts`/`autoDismissAlerts` are off). If a system dialog
  (e.g. a permission prompt) appears mid-run, the step times out and the
  failure screenshot shows it.
- **Flakiness budget.** The only intentionally soft assertion is the
  toast (4 s lifetime). Everything else waits with explicit timeouts.
  If a step fails, read `failure-page-source.xml` before re-running —
  it shows the actual XCUI tree at the failure point.

## Adding another flow

Copy `wardrobe-add-items.js`, keep the same step/cleanup/report shape,
and add any new `testID`s to the app code first (testID-only props, no
behaviour or visual change). Register the new flow's run command here.
