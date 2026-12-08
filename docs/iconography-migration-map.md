# Iconography migration map — Streamline → Hugeicons Free (Stroke Rounded)

**Status: migration complete (CP03B, Phase 06, Dec 8, 2026).** The audit +
mapping below (CP03) is the record of what was mapped; the outcome section
records what was actually migrated, excepted, or deleted.

## Migration outcome (CP03B, Dec 8, 2026)

- **Migrated: 55 names** — every live name except the two brand marks, now
  Hugeicons Free (Stroke Rounded) path data embedded in
  `components/ui/app-icon.tsx`, transcribed from
  `@hugeicons/core-free-icons@4.4.0` (`dist/cjs/<Name>Icon.js`). Path
  geometry unmodified; no icon-library npm dependency added.
- **Geometry adapted, icons not redrawn:** `AppIcon` now renders a 24×24
  viewBox at default stroke 1.5 (Hugeicons' native geometry), replacing the
  old 14×14 @ 1.25. The six call sites with an explicit `strokeWidth` were
  rescaled by 24/14 so their on-screen thickness is unchanged (tab bar
  focused 1.6 → 2.7, unfocused 1.1 → 1.9; Create `add` 1.8 → 3.1; viewer
  chrome 1.3 → 2.2).
- **Exceptions (permanent): `apple`, `google`** — brand marks with no
  Hugeicons equivalent. They keep their Streamline paths verbatim and render
  in the legacy 14×14 viewBox (`LEGACY_14_VIEWBOX` in `app-icon.tsx`).
- **`bookmark-filled`** — the filled treatment of `bookmark-01`'s path (fill
  instead of stroke), not a second lookup.
- **Meaning-changing swaps, decided:** `settings` → gear (`settings-01`);
  `shirt` → real shirt (`shirt-01`) at all 10 call sites (each uses it as a
  generic garment placeholder or "add a garment" affordance; none wants
  `wardrobe-01`). See the table notes.
- **Deleted: 4 dead names** — `briefcase`, `coffee`, `wind`,
  `nav-menu-vertical` verified unreferenced as `AppIcon` names in the
  worktree (only garment-taxonomy/color words in `lib/`) and removed from
  the catalogue. Catalogue is now **58 names**.
- **Visible changes to check on the specimen sheet** (`/icon-specimen`):
  `settings` (sliders → gear), `shirt` (wardrobe → shirt),
  `more-horizontal` (filled dots → stroked rings in the Hugeicons source),
  and the generally lighter default stroke (1.5 on a 24 grid reads lighter
  than 1.25 on a 14 grid at the same pt size). Visual verification itself is
  Karim's iPhone — not done here.
- **Version note:** the `shirt-01` / `t-shirt` paths vendored in
  `GarmentCategoryIllustration.tsx` (CP02) are an earlier Hugeicons
  revision — the 4.4.0 geometry differs slightly. The illustration paths
  were left as-is (out of scope for CP03B; both are valid Hugeicons glyphs);
  unifying the revision is a follow-up, not a CP03B gap.
- **Tests:** the catalogue test now pins the 58-name set, the 24×24 viewBox
  (14×14 only for the two exceptions), and the dead names' absence; a new
  specimen-data test pins that the sheet covers exactly the catalogue.

## Scope decision (why nothing was swapped at CP03)

DESIGN.md's "Iconography" section states the wholesale Streamline → Hugeicons
replacement "is a larger, separate, mechanical-but-visually-risky migration,
not something to fold into a design-presentation pass without its own
dedicated review." CP03 therefore completes as: (1) a full inventory audit of
the Streamline set, (2) a verified Hugeicons-equivalent mapping for every
name, and (3) verification that the convergence rule is in force. The
replacement itself still needed its own review — above all a visual check,
because Hugeicons paths are drawn on a 24×24 grid at stroke 1.5 while
`AppIcon` then rendered a 14×14 viewBox at stroke 1.25 (see "Migration
notes"). That review and replacement happened as CP03B (see "Migration
outcome" above).

## Inventory audit (Dec 8, 2026)

- **Source of truth:** `components/ui/app-icon.tsx` — 62 names, all Streamline
  3.0 free (CC-BY-4.0), path data embedded directly, 14×14 viewBox.
- **Live: 58 names.** "Uses" below is the count of static `name="…"` call
  sites; `dynamic` means the name only ever arrives via a ternary, a data
  structure (`icon:` field), or `weatherIcon()`; `weatherIcon` means it is
  only ever returned by `weatherIcon(code)` (`app-icon.tsx`) for the Week
  forecast badge.
- **Dead: 4 names** — no call site renders them (`briefcase`, `coffee`,
  `wind`, `nav-menu-vertical`). The migration should drop them from
  `AppIconName` rather than port them; they are mapped below only so a future
  call site that genuinely needs one knows the equivalent.
- **No ad-hoc SVG icons** anywhere else: the only files importing
  `react-native-svg` are `app-icon.tsx`, `GarmentCategoryIllustration.tsx`
  (Hugeicons + Tabler, licensed — see
  `docs/licenses/THIRD_PARTY_ICON_LICENSES.md`), `vesture-orbit.tsx`, and
  `zoom-hint-overlay.tsx` (both decorative motion, not icons). No emoji is
  used as a UI icon.
- **No icon-library npm dependency** is installed, and none was added.
- **No drift:** `app-icon.tsx` was not touched by WP1–WP5; its last changes
  predate Phase 06 (Save to Closet, Ask a Stylist, image/camera split,
  Saved Trips, trip outfits).
- **Convergence rule in force:** AGENTS.md + DESIGN.md "Iconography" — new
  icons come from Hugeicons Free (Stroke Rounded), embedded path data, MIT
  attribution in `THIRD_PARTY_ICON_LICENSES.md`. The 19 Hugeicons (+ 1
  Tabler `jacket`) already embedded in `GarmentCategoryIllustration.tsx`
  are the proof the rule is already the practice for new icons.

## Mapping table

"Equivalent" is a Hugeicons Free icon whose name exists in the free set at
`main` of `hugeicons/hugeicons` (verified Dec 8, 2026 against the cloned
catalogue, 6,143 files). Every entry below was checked for existence by
filename; geometry was spot-checked only where noted. A visual side-by-side
is still owed at migration time for every row.

| Streamline (`AppIconName`) | Uses | Hugeicons Free equivalent | Notes |
|---|---|---|---|
| home | 3 | `home-01` | |
| calendar | 1 | `calendar-01` | |
| person | 3 | `user` | |
| closet | 5 | `wardrobe-01` | |
| settings | 1 | `settings-01` | **Migrated (CP03B).** Streamline glyph was 3 sliders; `settings-01` is the gear. Deliberate call: the only call site is the profile menu sheet "Settings" row, where a gear reads instantly as Settings. |
| chevron-left | 10 | `chevron-left` | Migrated (CP03B). |
| chevron-right | 16 | `chevron-right` | |
| chevron-up | dynamic | `chevron-up` | |
| chevron-down | dynamic | `chevron-down` | |
| arrow-left | 7 | `arrow-left-01` | |
| arrow-right | 3 | `arrow-right-01` | |
| close | 27 | `cancel-01` | |
| add | 13 | `plus-sign` | |
| add-circle | dynamic | `plus-sign-circle` | |
| trash | 6 | `delete-01` | |
| bookmark | dynamic | `bookmark-01` | |
| bookmark-filled | dynamic | `bookmark-01` (filled) | No stroke equivalent: fill the same path, or take the Solid style of `bookmark-01`. |
| pencil | 3 | `pencil-edit-01` | |
| camera | 3 | `camera-01` | |
| camera-flip | 1 | `switch-camera` | No `camera-flip` in Hugeicons. |
| upload | 1 + dynamic | `upload-01` | |
| image | 2 | `image-01` | |
| archive | 1 | `archive-01` | |
| refresh | 6 | `refresh` | |
| heart | 1 + dynamic | `heart` | `favourite.svg` carries identical geometry — either name works. |
| thumbs-up | 3 | `thumbs-up` | |
| thumbs-down | 4 | `thumbs-down` | |
| star | 4 | `star` | |
| check | 7 | `tick-01` | |
| check-circle | 9 + dynamic | `checkmark-circle-01` | |
| circle | 3 | `circle` | |
| apple | 1 (auth) | **none** | **Exception — kept Streamline (CP03B).** `apple.svg` in Hugeicons is the fruit, not the brand mark. Sign-in buttons keep the Streamline path in the legacy 14×14 viewBox. Do not swap in the fruit. |
| google | 1 (auth) | **none** | **Exception — kept Streamline (CP03B).** `google.svg` is a stroke "G" in a circle, not the Google brand mark. Same treatment as `apple`. |
| magic-wand | 2 | `magic-wand-01` | |
| sparkles | 14 | `sparkles` | |
| eye | 2 + dynamic | `view` | |
| eye-off | dynamic | `view-off` | |
| layers | 2 | `layers-01` | |
| clock | 1 | `clock-01` | |
| warning | 1 + dynamic | `alert-02` | Triangle variant; `alert-circle` is the circular one. |
| tag | 5 | `tag-01` | |
| chat | 2 | `message-01` | |
| search | 2 | `search-01` | |
| briefcase | **dead** | `briefcase-01` | **Deleted (CP03B)** — verified unreferenced as an AppIcon name. (`briefcase` appears only as a garment-taxonomy word in `lib/`.) |
| coffee | **dead** | `coffee-01` | **Deleted (CP03B)** — verified unreferenced as an AppIcon name. (Only a brown-shade word in `lib/closet-match-taxonomy.ts`.) |
| swap | 3 | `exchange-01` | No plain `swap` in Hugeicons. |
| link | 1 | `link-01` | |
| sun | weatherIcon | `sun-01` | No plain `sun` in Hugeicons. |
| partly-cloudy | weatherIcon | `sun-cloud-01` | No `cloud-sun` in Hugeicons. |
| cloud | weatherIcon | `cloud` | |
| cloud-rain | weatherIcon | `cloud-rain` | |
| snow | weatherIcon | `snowflake` | Streamline glyph is a snowflake; `cloud-snow` is the cloudy variant. |
| thunderstorm | weatherIcon | `cloud-lightning` | |
| wind | **dead** | `wind` | **Deleted (CP03B)** — no call site and `weatherIcon()` never returns it. |
| shirt | 10 | `shirt-01` | **Migrated (CP03B) — `shirt-01` at all 10 call sites.** Deliberate call: the old glyph was a wardrobe (an exact duplicate of `closet`), not a shirt. Every site uses it as a generic garment placeholder (no-image fallback) or "add a garment" (Results "Add item to closet", shirt + plus badge); a real shirt reads as "a garment" better than a wardrobe, and no site wants `wardrobe-01`. |
| info | 2 | `information-circle` | |
| more-horizontal | 4 | `more-horizontal` | |
| suitcase | 2 | `luggage-01` | No `suitcase` in Hugeicons. |
| log-out | 1 | `logout-01` | |
| clothes-pattern | 1 | `t-shirt` | Streamline glyph is a T-shirt silhouette; `t-shirt` is the direct equivalent. (Not to be confused with `shirt-01` above.) |
| nav-menu-vertical | **dead** | `more-vertical` | **Deleted (CP03B)** — verified unreferenced as an AppIcon name. |
| mic | 1 | `mic-01` | |

## Migration notes (for the dedicated review)

1. **ViewBox rescale is the core mechanical risk — resolved at CP03B by
   adapting the component, not the icons.** `AppIcon`'s viewBox became
   24×24 at default stroke 1.5 (Hugeicons' native geometry); no path was
   redrawn or rescaled. The six explicit-`strokeWidth` call sites were
   rescaled by 24/14 so their rendered thickness is unchanged. Stroke weight
   at small sizes (13–16pt, the common call-site sizes) still needs the
   visual check — the specimen sheet (`/icon-specimen`) shows 14 / 20 / 28.
2. **Two names have no equivalent** (`apple`, `google` — brand marks). They
   stay Streamline (or are sourced as official brand assets) after the
   migration; the set is not 100% Hugeicons, and that is fine — the rule is
   convergence, not purity.
3. **One filled variant** (`bookmark-filled`) needs the filled treatment of
   `bookmark-01` (fill the stroke path, or the Solid style) — not a second
   icon lookup. **Done at CP03B** (fill treatment).
4. **Two glyphs change meaning** (`settings`: sliders → gear; `shirt`:
   wardrobe → shirt). Both need a deliberate call, not a mechanical swap.
   **Decided at CP03B** — see the outcome section and the table notes.
5. **Four dead names should be deleted**, not ported. Deleting them is safe
   today (no call site) but is a breaking `AppIconName` change — do it in the
   migration commit, not before. **Done at CP03B.**
6. **Attribution:** Hugeicons Free is MIT; when path data is embedded, add
   the used names to `docs/licenses/THIRD_PARTY_ICON_LICENSES.md` (same
   pattern as the 19 garment icons already listed there). **Done at CP03B.**
7. **Test guard:** `components/ui/__tests__/app-icon-catalogue.test.tsx`
   pins the 62-name catalogue. The migration updates that list (62 → 58
   after the dead names are dropped) and the `APP_ICON_NAMES` export in
   `app-icon.tsx` in the same change. **Done at CP03B** (58-name pin +
   viewBox pin + dead-name absence + specimen-coverage test).
