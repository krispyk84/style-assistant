# Vesture Design System — Swiss Editorial

> Referenced from `CLAUDE.md`. This is the single source of truth for Vesture's visual and interaction language — read it before touching any UI code. **This is a manifesto and a specification, not a style suggestion.** Every number here is a rule, not a default to override per screen.

## Direction

Vesture is the intersection of Josef Müller-Brockmann's grid discipline, Swiss modernist typography, Apple's interaction quality, and the restraint of COS/Jil Sander. It is a personal fashion editorial, not a wardrobe dashboard.

**The clothing and the outfit illustrations are the content. Everything else is scaffolding, and scaffolding should be nearly invisible.** Every screen is judged by one question: does this composition make the wardrobe/outfit the obvious subject, with the interface receding behind it?

Reject, on sight:
- Any screen that reads as "a React Native app" — default card stacks, pill badges on everything, shadow-lifted tiles, a sea of small icons.
- Gamified dashboards — rings, colorful stat tiles, badge collections.
- Decorative AI iconography (sparkles/wands as flourish, not function).
- Oversized greetings, fake status, generic AI-interface patterns.
- Gradients except a functional legibility scrim under text over imagery.

This is a **living document**: as each screen is actually rebuilt under this direction, its own entry goes in [Component patterns](#component-patterns) and [Screen status](#screen-status) below — this file documents what's true, not what's aspired to.

Two deliberate identity elements sit on top of the monochromatic foundation: **Switzer** (see [Typeface](#typeface)) as the one typographic voice everywhere, and **Swiss Vermilion** (see [Signature accent color](#signature-accent-color)) as a single, precisely-restrained brand color — approximately 2% of the interface, never a theme.

## Typeface

Vesture's typeface is **Switzer** — a contemporary Swiss grotesk from Fontshare (Indian Type Foundry), used everywhere: display text, body copy, buttons, navigation, the wordmark. This replaced the native system font (the previous direction, "native iOS simplicity" via San Francisco everywhere) once typography became a deliberate identity lever in its own right — Switzer's architectural precision and restraint reinforce the same Swiss-editorial direction the system font pass started, just with a real, ownable voice instead of borrowing the platform's.

**Source and license**: [Fontshare](https://www.fontshare.com/fonts/switzer), ITF Free Font License (FFL) v2.0 — free for personal and commercial use, including embedding in mobile applications, no attribution required. The original font files and the full license text are retained in `assets/fonts/switzer/` (see that directory's own `README.md`) — never delete or re-license them without reading FFL v2.0 first.

**Bundled weights** (static files, not the variable font — static is predictable and simpler for React Native's `fontFamily`-per-weight model): Light, Regular, Italic, Medium, Semibold, Bold. Thin/Extralight/Extrabold/Black exist in the source but aren't bundled — nothing in this system calls for them, and every unused weight is pure app-size cost.

**Registration**: the `expo-font` config plugin in `app.config.ts` embeds all six files into the native iOS bundle at build time (`UIAppFonts` in Info.plist), not an async `useFonts()` JS hook. This means every weight is available to the native layer from process launch — no loading gate, no flash of the wrong font during startup, and it's why adding/changing a bundled font **requires a new native build** (`npm run deploy`), not just a JS bundle update — see the Deploy section in `CLAUDE.md`.

**Internal family names** (verified with `fontTools` against the actual embedded PostScript names — never guess these from a filename): `Switzer-Light`, `Switzer-Regular`, `Switzer-Italic`, `Switzer-Medium`, `Switzer-Semibold`, `Switzer-Bold`. `constants/theme.ts` exports these as `fontFamilies.{light,regular,italic,medium,semibold,bold}` — reference that object directly in new code, never a raw string literal.

**Weight is never synthesized — and `fontWeight` is not a no-op.** Each Switzer weight is a distinct font file. Pick the family for the weight you want — `fontFamilies.semibold`, not `fontFamilies.regular` + `fontWeight: '600'`. On React Native iOS (verified against RN 0.81.5's `RCTFontUtils.mm`, see `docs/phase-02a-audit.md` §5), a `fontWeight` beside a custom `fontFamily` is **not ignored**: RN loads the named face, switches to its family ("Switzer"), then picks the face in that family *closest to the requested weight*. So `fontFamilies.regular` + `fontWeight: '600'` silently renders **Semibold**, and `Switzer-Medium` + `'600'` renders Semibold too. That is exactly how `FONTS.sansMedium` + `fontWeight: '600'` rendered Semibold at 130 call sites until Phase 02A removed the pairs. Never put a `fontWeight` on a Switzer style. The one sanctioned exception is React Navigation's `Theme.fonts` (`constants/themes.ts`), whose type requires a weight; there each weight matches its own family's face exactly. The same rule applies to italics: use the real `fontFamilies.italic`, never `fontStyle: 'italic'` on an upright family.

## Grid system

Vesture's grid is built from the spacing scale that already exists in `constants/theme.ts` — formalized here as enforceable rules, not reinvented with new numbers.

- **Content margin**: `spacing.lg` (20pt) fixed left/right on every screen. This is already how `AppScreen` works — the rule is: **never override it per-screen**. A composition that wants more drama uses full-bleed imagery that breaks the margin deliberately (see below), not a screen that quietly uses a different margin.
- **Base unit**: 4pt. Every spacing value in the scale (`xs:6, sm:10, md:16, lg:20, xl:28, xxl:36`) is a considered interval on that base, not arbitrary — use the token that matches the relationship you're expressing (see [Vertical rhythm](#vertical-rhythm)), never a bespoke pixel value.
- **Grid columns**: the closet/garment grid is 3 columns with `spacing.sm` (10pt) gutters — the established, correct density for garment thumbnails at phone width. Any new image grid (e.g. a future "Lookbook" grid) uses this same 3-column/10pt-gutter system by default; a different density is a deliberate exception, documented at the point of use. The one such exception is the Closet itself (Craft Pass 08, WP3): an adjustable density — 2 columns (detailed editorial), 3 (everyday, the default), 4 (rapid scanning, only where the viewport is wide enough and the text size small enough) — with the preference persisted. Looks stays 2 columns; the Closet is an inventory, Looks is the visual archive, so they deliberately do not share a density.
- **Full-bleed break**: imagery that breaks the content margin (Home hero, outfit illustrations in large mode) extends to the physical screen edge — `0`, never a near-zero approximation. There is no "almost full-bleed."
- **Alignment, not centering**: left-align text blocks and content groups by default. Centering is reserved for single short elements in genuinely symmetrical contexts (the wordmark, a button label, a modal's icon+message). A screen's eyebrow/title/body stack starts at the content margin and stays there — it does not re-center for "impact."

## Typography

`components/ui/app-text.tsx`'s `AppText` is the canonical text primitive — the **only** place font size/weight/line-height combinations are defined. Hierarchy is built from **size, weight, and spacing — never from boxes, pills, or background fills.** A role's numbers change in this one table, not at individual call sites; new screens pick the closest existing role rather than inventing a one-off size.

| Semantic role | Variant (legacy alias) | Size/Line height | Weight (family) | Tracking | Use |
|---|---|---|---|---|---|
| **Display** | `editorialDisplay` (`hero`) | 40/44 | Light | −0.4 | Home's outfit title, a screen-level editorial statement — once per screen, max |
| **Heading** (screen) | `pageTitle` (`heroSmall`) | 32/36 | Medium | −0.3 | Secondary screen header (Settings, "Your Week", ...) |
| **Heading** (section) | `sectionHeading` (`display`, `title`) | 24/30 | Medium | −0.2 | Card/section heading |
| **Heading** (minor) | `subheading` | 20/26 | Medium | none | Between a section heading and an item title — available, not mandatory |
| **Title** | `itemTitle` (`sectionTitle`) | 17/22 | Medium | none | A single item's name — garment, outfit, saved look |
| **Body** | `body` | 16/23 | Regular | none | Default reading text |
| **Supporting** | `secondaryBody` | 14/20 | Regular | none | Supporting copy — hints, descriptions, secondary rows, error messages |
| **Metadata** | `metadata` (`meta`) | 12/16 | Regular | none | Small factual text — brand, category, tier, dates, counts, fine print |
| **Label** | `label` | 13/18 | Medium | none | A control's own text — chip/segment/option labels, input field labels, compact text actions in a row or panel |
| **Numeric** | `numeric` | 22/26 | Medium | none | A number that *is* the content — Week's date numeral, a measurement, a score in a row |
| **Caption** | `caption` | 11/14 | Medium | none | A dense 2–3-column grid caption under a thumbnail — a garment tile's name, and its brand line in `tone="muted"` (one role, not a family of sizes); also the garment provenance line, "Starting piece" anchor caption, and fragrance reason line |
| — | `link` | 15/22, underlined | Medium | none | Inline text link |
| — (Metadata, restricted) | `eyebrow` | 11, uppercase | Semibold | +0.8 | Category label — **restricted use, see below** |

Two more roles exist outside `AppText` because they style a raw `Text`/native config, not a component (`constants/theme.ts`'s `typography` export):

| Role | Size/Line height | Weight (family) | Use |
|---|---|---|---|
| `typography.button` | 15/20 | Medium | `PrimaryButton`, `ActionPill` labels |
| `typography.navigation` | 11/15 | Medium | Tab bar labels |

The legacy variant names (`hero`, `heroSmall`, `display`, `title`, `sectionTitle`, `meta`) still work — they're aliases resolving to the roles above — but new code should use the current variant name. `display` and `title` are the same role: a deliberate merge of two historically-identical variants, not two separate sizes to pick between. **Watch the name collision:** the legacy `display` and `title` aliases are *not* the semantic Display/Title roles — both resolve to `sectionHeading`. Semantic Display is `editorialDisplay`; semantic Title is `itemTitle`.

The **Semantic role** column (Phase 02A) is the vocabulary to reason and review in. It maps onto the existing variants, not a parallel API, and only `label` and `numeric` were genuinely new variants. Notes on those two:

- **`label`** covers the single most common raw size in the app (13pt, ~170 literals at the Phase 02A audit, nearly all control labels). A **selection control keeps one role for both states**: segmented control, chips, option cards and pill pickers all render selected and unselected in `label`, and signal "selected" with fill/border/colour. Each of those controls already has such a cue, so a Regular-vs-Medium weight swap per state is no longer used. Full-size button labels stay on `typography.button` (15/20). Tab labels stay on `typography.navigation`.
- **`numeric`** needs no `fontVariant: ['tabular-nums']`. Switzer's default figures are already tabular (every digit 576 units wide; the font has no `tnum` feature, checked with fontTools), so dates and measurements align in columns as-is. A headline score that earns the reserved Semibold emphasis (Weight discipline, below) names `fontFamilies.semibold` explicitly. That is a deliberate emphasis, not this role.
- **Native `TextInput`** text can't be an `AppText`. Take its family/size from the table with `textRoleStyle(variant)` (exported from `app-text.tsx`): usually `body`, or the role of the read-only text it mirrors. Apply only `fontFamily`/`fontSize`, because a `lineHeight` on a single-line iOS `TextInput` shifts the glyphs off centre.
- **Caption (added in the 02B Closet gallery pilot):** the deferred `caption` decision landed there — one role, 11/14 Medium, for dense 2–3-column grid captions under a thumbnail (`ClosetGrid`'s tile title, its brand line in `tone="muted"`). The brand does not earn a second, smaller role. The same role is the home for `GarmentTile`'s provenance/anchor captions and the fragrance reason line (the Outfit Details pilot defined its own 11/14 Regular `caption` for those; the merge keeps this single Medium definition for both pilots' uses — one role, one definition — and those lines now render Medium, their distinction staying the colour, not the weight). See `docs/phase-02a-typography-baseline.md` for the full raw-size baseline that Phase 02D ratchets against.

### Tracking and kerning

- Letter-spacing is reserved for the two largest display roles (a subtle *negative* tightening — the opposite of the old uppercase-eyebrow "dashboard" look) and the one restricted `eyebrow` exception (positive, for legibility at a tiny uppercase size). Every other role uses Switzer's natural spacing — no artificial tracking on body text, buttons, or navigation labels.
- The wordmark (see [Wordmark](#wordmark)) uses its own formula (`size * 0.02`), independent of this table — it's a single short word at a controlled size, not a role reused elsewhere.

### Weight discipline

- **Prefer Regular and Medium** — the large majority of Vesture's text should be one of these two.
- **Light is for `editorialDisplay` only** — a large standalone heading, never body text or anything small enough that a thin weight would hurt legibility.
- **Semibold and Bold are reserved for meaningful emphasis** — a confidence score, a price, a genuinely critical callout. Not a default "make the heading pop" move; `sectionHeading`/`pageTitle` already carry enough weight at Medium.
- **No more than two weights visible in a single viewport's worth of text** (e.g. Medium for a heading, Regular for the body) — a third weight reads as indecision, not emphasis.
- **Never synthesize weight or italics.** Switzer's weights are separate font files (`fontFamilies.light/regular/medium/semibold/bold`, plus `fontFamilies.italic`). Setting `fontWeight` on top of a family does **not** do nothing: on iOS it re-selects the closest-weight Switzer face, silently overriding the family you named (see [Typeface](#typeface)). `fontStyle: 'italic'` on an upright family is equally unreliable. Pick the file for the weight/style you actually want, and put no `fontWeight` beside it.

### Uppercase discipline

The single biggest tell that a screen still reads as "generic dashboard" is uppercase labels stacked above every single block of content — `BUSINESS`, `TARGET TIER`, `STARTING PIECES`, `STYLING DNA`, `VIEW ITEM`. That pattern is now **the thing being corrected**, not the house style.

- `eyebrow` (uppercase, tracked) is reserved for a genuine **category/taxonomy tag directly beside its subject** — a tier label next to a title, a tab's active section. It is never a section header standing alone above a block of content.
- A section within a screen gets its structure from **a `sectionTitle` in sentence case**, from spacing, and from a hairline rule if genuinely needed — not from an uppercase eyebrow acting as a label.
- When auditing an existing screen, every standalone uppercase eyebrow that isn't a true category tag next to its subject is a finding: replace it with sentence-case `sectionTitle`, or remove it if the content's position already makes its role obvious (progressive disclosure — see below).

### Button and control labels

- Sentence case is the default for every button, segmented-control option, tab label, and action-row label. Uppercase + letter-spacing is reserved exclusively for the `eyebrow` variant's restricted category-tag use above — never apply it to an ordinary control just to look "designed."
- Keep labels short enough to read on one line at standard text sizes — a label that wraps inside its control (e.g. three equal-width action pills sharing one row) is a sizing bug, not something to fix by shrinking the font or clipping text. Shorten the label or reconsider the row's layout (fewer pills, an icon-only secondary action with an accessible label) instead.
- A control whose underlying value is a kebab-case enum (e.g. `'prefer-trousers'`, `'shorts-ok'`) never displays the raw value CSS-uppercased — map it to a real display label (`SegmentedControl`'s `displayLabels` prop, `PickerConfig.displayLabels`) so it reads as the word a person would actually say.

### Hierarchy rules

- Establish hierarchy through the role table above, generous negative space, and alignment — not through adding a card, border, or background tint around "the important thing."
- A headline earns `editorialDisplay`/`pageTitle` only once per screen. Everything else is `sectionHeading` or smaller — competing heroes flatten the hierarchy they're supposed to create.
- Numeric information (dates, measurements, prices) should align cleanly in place — don't let digit widths cause ragged columns in a list of otherwise-aligned rows.

### Implementation examples and prohibited patterns

```tsx
// Correct — goes through the centralized system
<AppText variant="sectionHeading">Travel wardrobe</AppText>
<AppText variant="secondaryBody" tone="muted">3 looks planned</AppText>

// Wrong — ad hoc size/weight/family at the call site, even if the
// numbers happen to match a role above. The point isn't the number,
// it's that a future change to that role should need one edit, not a
// repo-wide find-and-replace.
<Text style={{ fontFamily: 'Switzer-Medium', fontSize: 24, lineHeight: 30 }}>
  Travel wardrobe
</Text>
```

- **Prohibited**: a raw `fontFamily: 'Switzer-...'` string literal outside `constants/theme.ts` — always go through `fontFamilies`/`typography`/an `AppText` variant.
- **Prohibited**: `fontWeight` or `fontStyle: 'italic'` layered on top of a Switzer family (see "Weight discipline" above). On iOS, `fontWeight` swaps in a different Switzer face, which is how 130 "Medium" labels rendered Semibold until Phase 02A.
- **Prohibited**: a new bespoke `fontSize`/`lineHeight` pairing invented at a call site when an existing role is a close enough fit — extend the role table instead if every screen needs something a role doesn't yet cover.
- **Approved exception**: the root `app/_layout.tsx` `ErrorBoundary` (the outermost crash screen, which can render before providers/fonts are guaranteed ready) and its stack-trace display (`fontFamily: 'Courier'`, deliberately monospace) stay on system fonts — robustness for a screen that exists because something else already went wrong outranks brand consistency there.
- **Approved exception**: native OS-controlled surfaces (the keyboard, system alerts/action sheets, share sheets) render in the system font regardless — Vesture doesn't and can't restyle them, and shouldn't try to.

## Vertical rhythm

Three spacing intervals cover nearly everything — pick the one that matches the relationship, don't invent a fourth:

- **`spacing.xs`–`spacing.sm` (6–10pt)**: between tightly related elements — a label and its value, an icon and its text.
- **`spacing.lg` (20pt)**: between a heading and its body, between unrelated rows in a list.
- **`spacing.xl`–`spacing.xxl` (28–36pt)**: between distinct sections of a screen — the boundary a reader should feel as "now we're talking about something else."

A screen with uniform 16pt gaps everywhere has no rhythm — vary the interval deliberately to signal grouping, exactly like a Swiss grid uses unequal module spacing to show relationship, not just fill space evenly.

## Image composition and cropping

Imagery is Vesture's actual content; these rules exist to protect it.

- **Never crop a garment's defining silhouette.** A `cover` crop is for trimming *backdrop*, not the subject. The earlier assumption here — that the generation prompt's own ~85–90%-of-canvas framing target made a `cover` crop safe by construction — doesn't hold in practice: a single-item sketch's real composition varies per generation (a bag's handles touching the frame edge, confirmed by a real reported example), and the item-sketch pipeline is only ever at 1:1 (footwear/accessories) or 2:3 (garments), never a match for an arbitrary container's own aspect ratio. If a crop would cut into a hem, collar, handle, or shoe, the frame is wrong, not the crop mode — see domain/ai-prompts/closet-item-sketch.prompts.ts's composition rules and backend/src/ai/image-composition-check.ts's edge-clipping guardrail for the generation-side half of this fix.
- **Full-bleed** (Home hero, large-mode outfit sketches): `resizeMode/contentFit: 'cover'`, radius `none`, no border — the image IS the screen edge. This is *complete-outfit* imagery (a figure, not a single product), where the composition is already centered with generous margin on every side per `sketch-style-preamble.ts`'s own rules, and a `cover` crop only ever trims backdrop at a full-bleed edge, never a described detail.
- **Thumbnails** (closet grid, horizontal strips, small list rows): near-square, `radius.sm`–`radius.md`, `cover` — consistent crop behavior across every grid so browsing feels like one coherent archive, not mixed aspect ratios. A thumbnail's job is to identify the item at a glance, not to guarantee every edge is visible.
- **Garment detail / single item** (the item detail sheet, a purchase-evaluation hero image, a save-to-closet preview, a fragrance bottle's own detail view — anywhere a single item's full silhouette is the point, not just identification): always `contain`, never `cover`, regardless of how well the container's aspect ratio matches the sketch's own. Fill any resulting letterbox with the container's own near-white `card`/backdrop color, which already matches the sketch's own studio backdrop — this reads as a continuation of the backdrop, not a visible gap. Full-item visibility takes priority over a tightly-filled frame.
- A caption or action never floats directly on top of image content without a legibility scrim — and the scrim is functional (just enough contrast to read text), never a decorative gradient treatment.
- **Any photo of a person's face** (a reference headshot, a stylist portrait) sets `contentPosition="top"` alongside `contentFit="cover"`, so a crop never cuts off the face — the one case where cropping *toward* an edge rather than centering is correct. This only ever changes the *displayed* preview; the underlying stored asset (e.g. `profile.headshotImageUrl`, the real file used for AI generation) is never touched by a display-only prop.

## Surfaces — cards are not the default

A card (filled/bordered rounded rectangle) is a **deliberate container for genuinely separable content**, not the default way to group anything.

Before reaching for a card, ask: can this be expressed with whitespace, a hairline `border`-colored rule, and alignment instead? If yes, do that.

Legitimate card use:
- A discrete, tappable unit in a list/grid (an outfit result, a saved look) where the boundary IS the affordance.
- A modal/sheet's own surface.
- A genuinely self-contained aside (an info callout) that must visually interrupt the reading flow.

Avoid:
- Nesting a card inside a card.
- A pill-shaped container around ordinary text that isn't a tag, chip, or button.
- A shadow for depth that isn't `AppScreen`'s own floating-back-button pattern (functional, scroll-triggered) — decorative elevation is off the table.
- Wrapping a whole section in a bordered box just to "separate" it from the section above — use `spacing.xl`+ and a `sectionTitle` instead.

## Information density and progressive disclosure

- Show the decision-relevant information first; defer explanation. A screen's first viewport should let the user act (confirm an outfit, pick a day) — rationale, secondary stats, and metadata are a scroll or a tap away, not stacked above the primary content.
- Delete labels whose content is self-evident from position or type (an image doesn't need a "PHOTO" eyebrow above it; a price doesn't need a "PRICE" label if it's the only number in that row).
- One primary action per screen/card, visually dominant; secondary actions are quieter (text-weight, not another filled pill) or tucked into a contextual menu/sheet.

## Editorial Copywriting

Vesture's Swiss Editorial discipline extends to its writing, not only its layout. Every label, heading, description, and instruction should justify its presence — the app communicates through imagery, typography, and composition first; words fill in only what those can't carry on their own. A real, on-device-reported regression drove this section into permanence: the Outfit Details screen had accumulated a heading and a supporting sentence above a self-explanatory button ("Make it yours." / "See how the complete look works on you." above "Review my outfit"), a link label stating the obvious ("Explore the styling" for an action that just expands the paragraph already on screen), and a full AI-generated sentence as the screen's own title sitting directly beneath a tier label that was already shown twice elsewhere on the same screen.

- **Say less.** If a sentence doesn't change what the user does next, cut it. A button whose icon and label already state the action doesn't need a heading and a sentence above it too.
- **Don't state the obvious or repeat information.** A category already evident from an image or an adjacent label doesn't need its own caption; a value shown once elsewhere on the same screen doesn't need stating again (see "Canonical Outfit Details"'s header redesign — the tier label used to appear three times on one screen).
- **Prefer short, natural phrases over clinical or decorative ones.** "Not for me" over "Hate it"; "Ask about this look" over "Ask a question about this look"; "Read more" over "Explore the styling" when the action is simply expanding the paragraph already visible (reserve a more specific label only for an action that genuinely opens something else).
- **Sentence case everywhere**, except the one deliberately restricted `eyebrow` typography role (a genuine category/taxonomy tag directly beside its subject — see "Uppercase discipline"). A garment's "Starting piece" caption is sentence case, not an uppercase eyebrow treatment, even though an earlier pass had it as one.
- **Short, concise display names for AI-generated or wardrobe garment descriptions**, computed deterministically (`lib/garment-display-name.ts`'s `shortenGarmentDisplayName` — a stoplist of filler words, one redundant-suffix collapse, one shade/base-color redundancy collapse, and reordering to lead with the garment's color), never via a second AI call. The full original description is always preserved untouched in the underlying data and shown in full in the piece's own detail view on tap — the short form is a display-only convenience, never a destructive edit.
- **Progressive disclosure for anything detailed.** A long styling rationale shows its first sentence with a "Read more" toggle for the rest (`StylistsNote`); a "best match, not a certainty" nuance belongs in the item's own detail sheet (`ClosetItemSheet`'s explanatory caption), not repeated on every grid tile.
- **Consistent ownership/closet-match terminology** across every surface this touches: "In your closet" (a direct reference), "Closet match" (a fuzzy AI-attached match — the grid's own concise form of "best closet match"), "No closet match" (none found) — see "Garment provenance" above. Never reworded differently in two places for the same claim.
- **No additional AI requests for cosmetic text formatting** — not to shorten a garment name, not to rewrite a title, not to summarize a rationale. Every rule above is a deterministic, synchronous, offline transformation of data the recommendation already produced.

This is a standing rule for all future development, not a one-time rewrite — a new screen or control gets the same scrutiny before it ships, not a retrofit after a user notices the clutter. It does not mandate revisiting every existing screen at once; apply it as screens are touched.

## Navigation architecture

Current structure: 5 tabs — **Home, Week, Create, Looks, Closet**. Create is the one exception to "every tab is a destination": tapping it never navigates — it's intercepted (`tabPress` → `e.preventDefault()`, same mechanism the old More tab used) and opens the global **Create sheet** instead, so the user always lands back on whichever tab they were already on when they dismiss it. It renders as a raised black circle with a white plus, not a conventional icon+label tab — the one place DESIGN.md's "pills are reserved for genuine pill shapes" rule explicitly includes a circular control.

**Create sheet** ("Create a look", `components/create/CreateSheet.tsx`): exactly 3 plain rows, no promotional cards —
1. **Style a piece** — "Start with one garment. Explore what goes with it." → the open-ended anchor-item flow (`/create-look`, no preselected item); may suggest items the user doesn't own.
2. **Build from closet** — "Create looks using only what you own." → the existing closet-constrained `GenerateOutfitsModal` flow, unchanged; disabled with a short readiness hint when the closet doesn't yet meet the minimum variety bar.
3. **Ask a stylist** — "Tell us what you need. Get a personalized look." → the conversational stylist flow (`/stylist-outfit`).

These three stay functionally distinct — different recommendation logic, never merged — per their own descriptions above.

**Profile/menu entry point**: the destinations the old More tab held (Travel Planner, Haircut Planner, Settings, sign out) relocated into Home's existing header button, which now opens `components/profile/profile-menu-sheet.tsx` — a plain hairline-divided row list (Profile, Travel Planner, Haircut Planner, Settings, Sign out), not a tab. Triggered from Home specifically (not globally) since that's where the entry point already lived; one tap back to Home reaches it from anywhere.

- Infrequent, non-navigational actions (regenerate, delete, change photo) belong in a contextual sheet or inline menu at their point of use — never a new tab or a permanently visible toolbar.
- Prefer a native sheet (modal, action sheet) for a focused sub-task over pushing a new full screen, when the task doesn't need its own back-stack entry.
- Any new top-level feature is evaluated against "does this deserve a tab, or is it a card/entry point from Home, the Create sheet, or Closet" — default to the latter.

### Presentation patterns — choose by purpose
<a id="presentation-patterns"></a>

A presentation is picked for **what the user is doing**, not for how it looks. `BottomSheetModal` is the canonical *sheet*. It does **not** replace every `Modal`. Full contract, per-Modal classification and conversion status: `docs/phase-02a-modal-contracts.md`.

| Purpose | Presentation | Component | Examples |
|---|---|---|---|
| **Short decision**: pick one of a few actions, a quick preview, a small form field | Bottom sheet | `components/ui/bottom-sheet-modal.tsx`'s `BottomSheetModal` | Swap chooser, a suggested piece's detail, "Add a piece", the weather forecast |
| **Selection from a list** of known values | Selection sheet (a bottom sheet with a checked row list) | `components/ui/selection-sheet.tsx`'s `SelectionSheet` | Wardrobe property values via `PropertyRow` |
| **Creation and editing**: multi-field forms, anything with its own scroll, keyboard and save/cancel | Full screen: a pushed route, or a full-screen `Modal` with a nested `SafeAreaProvider` when it must stay above the current stack | Route, or raw `Modal` (`presentationStyle` full screen) | Add to closet, Closet item detail/edit, Style a piece |
| **Image inspection**: zoom, pan, swipe between images | Immersive | `useImmersiveViewer()` for outfits; `ClosetItemImmersiveViewer` for a single item | Every outfit illustration; the closet item hero |
| **Confirmation** of a destructive or irreversible step | Native `Alert.alert` (two buttons, destructive style) or an inline two-step confirm inside the sheet/screen that owns the action | `Alert` / inline `PrimaryButton variant="danger"` | Remove an item, Sign out |
| **System capture/sharing** | Native OS UI | `expo-image-picker`, camera route, share sheet | Never restyled |

Rules:
- **A raw `Modal` is still correct** for full-screen creation/editing, for the immersive viewers, and for a sheet with custom behaviour `BottomSheetModal` doesn't own yet (multi-step state, a long internal scroll with its own dismiss rules). New code needs a reason to hand-roll a sheet; "it already existed that way" is a reason to leave it, not to copy it.
- **Native `Alert.alert` stays the confirmation dialog.** It is accessible, keyboard-free, and OS-styled, and Vesture doesn't restyle OS surfaces (Typography → approved exceptions). A centered custom confirmation card is not a pattern.
- **Centered dialogs are not a pattern.** The existing centered "selection dialogs" (`WeekPickerModal`, `CategoryFilterModal`, `ProfileFormView`'s `PickerModal`, `StylistChooserModalView`) are legacy. They migrate to `SelectionSheet`/`BottomSheetModal` per screen in Phase 02B+. Don't add another.
- **Never stack a native presentation on a dismissing sheet.** Launching the camera/photo library while a sheet's exit animation is still running asks iOS to present over a view that is leaving. Hand off from `onDismissed`, which fires after the sheet has unmounted.

**Shared presentation checklist.** Every sheet and modal meets all of these. `BottomSheetModal` meets them by construction, and anything else must meet them by hand:

1. **Dynamic Island / top inset.** Content never sits under the island or status bar. A sheet's height is capped below `insets.top`.
2. **Safe areas.** A core RN `Modal` is a separate native window on iOS, so **it needs its own nested `<SafeAreaProvider>`**. `useSafeAreaInsets()` read from the app's outer provider inside a `Modal` can't be trusted (the documented Immersive Viewer / Closet Item Detail gotcha). Sheets pad the bottom by `insets.bottom` for the home indicator.
3. **Keyboard avoidance.** Anything with a `TextInput` lifts above the keyboard (`KeyboardAvoidingView`, `behavior="padding"` on iOS).
4. **Scrolling.** Long content scrolls inside the sheet's `maxHeight`. Drag-to-dismiss lives on the handle, so it never competes with the content's scroll.
5. **Dismissal.** A sheet closes on backdrop tap, drag-down (distance *or* velocity, `lib/sheet-gesture.ts` / `motion.swipeCommitThreshold`), Android back (`onRequestClose`) and the VoiceOver escape gesture. A full-screen modal has an explicit, labelled close/cancel control.
6. **Background dimming.** `theme.colors.overlay` only, never an ad-hoc `rgba(…)`. The backdrop fades, and never slides with the sheet.
7. **Accessibility.** `accessibilityViewIsModal` on the surface, a labelled backdrop ("Dismiss"), labelled icon-only close buttons, and focus returning to the trigger on close (native `Modal` behaviour).
8. **Motion.** Use the `motion` tokens only: enter `motion.duration.modal` with `Easing.out(Easing.cubic)`, exit `motion.duration.crossfade`, snap-back `motion.spring.standard`. No bounce. Under **Reduce Motion** the sheet doesn't slide; it crossfades in place.
9. **State restoration.** Content stays mounted through the exit animation, so nothing flashes empty. Re-opening mid-exit reverses from the current position. In-progress input in a full-screen editor lives in its form hook, not in the presentation.

## Component anatomy

- **Buttons**: `components/ui/primary-button.tsx`'s `PrimaryButton`, `radius.sm` (6pt), never a 999pt pill. One `accent`(ink)-filled `primary` action per viewport; everything else is quieter. Variants (Phase 02A):
  - `variant="primary"` — ink fill, inverse label. The one primary action.
  - `variant="secondary"` — surface fill, hairline `border`, ink label.
  - `variant="danger"` — surface fill, semantic `danger` border and label. For a destructive action (Remove, Delete, Sign out), including the confirm step of a two-step delete. Outlined, not filled: a destructive action is never the visually dominant filled button. **Never Swiss Vermilion** — `brandAccent` is brand, never danger's job.
  - `size="compact"` — 44pt (the touch-target floor) instead of 50pt, `spacing.md` side padding. For a button sharing a row or sitting in a dense panel. Not a way to make a primary action less important; that is `secondary`.
  - `icon` — an optional leading `AppIcon` (18pt, 16pt compact) in the label colour. `loading` replaces it with the small Orbit rather than adding a second element, so the button never resizes.
  - Always `accessibilityRole="button"`, labelled by its visible text unless `accessibilityLabel` is passed; `accessibilityState` carries `disabled` and `busy`. Disabled rests at `motion.press.opacityDisabled` (0.5).
  - `ActionPill` (`components/forms/look-form-primitives.tsx`) is the existing compact secondary-with-icon button on a `subtleSurface` fill. It overlaps `PrimaryButton variant="secondary" size="compact" icon=…`; new code uses `PrimaryButton`, and `ActionPill` folds in once its three consumers are migrated with an on-device check.
- **Lists**: hairline `border`-colored dividers between rows, not individual card boxes per row, unless the row is independently draggable/swipeable/tappable-as-a-unit (then it's a card, per [Surfaces](#surfaces--cards-are-not-the-default)).
- **Tags/chips**: pill shape reserved for genuine filter/selection chips (tappable, stateful) — not for displaying static metadata that reads fine as plain text.
- **Sheets**: `theme.colors.overlay` backdrop, `theme.colors.surface` fill, top corners only rounded (`radius.lg`), drag handle, no separate "header card" inside it. `BottomSheetModal` renders all of this itself, so a call site passes only content. When to use a sheet at all: [Presentation patterns](#presentation-patterns).
- **Screen header**: `components/ui/screen-header.tsx`'s `ScreenHeader`. Back chevron (theme-aware, labelled "Back", 44pt target via `hitSlop`), an optional sentence-case `itemTitle` (never an uppercase eyebrow), and an optional `rightAction` slot. Mutually exclusive with `AppScreen`'s `floatingBack`.
- **Empty / error states**: `EmptyState` (plain left-aligned `itemTitle` + `secondaryBody` + at most one action, with no card) and `ErrorState` (the same, plus optional `onRetry` as the primary action and `failedDetail` as `metadata` fine print). See [Error and recovery](#error-and-recovery).

## Vesture Motion & Interaction

Motion is how the interface communicates, not decoration on top of it. Every movement orients the user (where did this content come from, where is it going) or acknowledges a touch — nothing is animated purely for flourish, and nothing ordinary is left to feel abrupt, mechanical, or delayed. Inspiration: Apple Photos, Apple Music, Things 3 — precise, purposeful, restrained, natural. The goal is not for Vesture to look animated; it's for Vesture to feel fluid.

### Timing tokens

`constants/theme.ts`'s `motion` object is the single source for every duration/spring/press value — never a bespoke number at the call site.

| Token (`motion.duration.*`) | Value | Use |
|---|---|---|
| `touch` | 80ms | A Pressable's own press-in/press-out feedback |
| `small` | 150ms | A checkbox, a toggle, an icon swap |
| `selection` | 180ms | A segmented control's pill, a tab's active indicator |
| `crossfade` | 220ms | An image replacing a placeholder, a loading state resolving |
| `expand` | 250ms | An accordion, a collapsible detail section |
| `detail` | 340ms | Opening a thumbnail into its full view |
| `modal` | 340ms | Sheet/modal presentation |
| `spatial` | 400ms | A full-screen handoff with real spatial meaning |
| `breathe` | 2000ms | A skeleton's full breathe (in + out) — an ambient pulse, never a transition |

`motion.spring.standard`/`.gentle` are plain `{damping, stiffness, mass}` data, compatible with both the core `Animated` API and Reanimated's `withSpring` — no overshoot or bounce by design; natural deceleration, never elastic. `motion.press.opacityActive`/`.scaleActive` (0.98) are the standard press-feedback values, and `motion.press.opacityDisabled` (0.5) is the one static disabled opacity; `motion.loading.minOpacity` (0.6) is a skeleton's breathe floor — the dimmest point of the pulse; `motion.swipeCommitThreshold` (60pt) is the drag distance past which a swipe commits rather than snapping back.

**Easing**: `Easing.linear` is reserved for deliberately mechanical indicators (Vesture Orbit's rotation) — everywhere else, prefer `Easing.out(Easing.cubic)` (deceleration, the default for something settling into place) or `Easing.inOut(Easing.ease)` (a symmetric crossfade/pulse). These are cheap RN composables imported directly where needed, not precomputed tokens.

### Navigation patterns

- **Forward (push)**: native platform transition (`animation: 'default'` on iOS — slide-from-right) for every screen that represents "going deeper into the hierarchy." This is the root `Stack`'s actual default (`app/_layout.tsx`) — a screen only overrides it for a specific, documented reason (the splash/auth handoff screens render the same-looking content either side of the transition, so a 'fade'/'none' is correct there; `camera-capture` is a bottom-sheet-style presentation, hence `slide_from_bottom`).
- **Back**: the reverse of forward — this falls out of using the native transition rather than a custom one, and is also what restores the native interactive swipe-back gesture's natural feel. A custom transition (e.g. a blanket 'fade') visibly fights the swipe-back gesture, which is tuned against the native slide.
- **Tabs**: instant, no animation, by design (React Navigation's bottom-tabs default) — switching tabs is not "going deeper," it's changing which top-level mode you're in. Tab screens stay mounted (not conditionally torn down) so scroll position and in-progress state survive a tab switch.
- **Modals/sheets**: a short-decision sheet uses `BottomSheetModal`, which owns the slide-up (`motion.duration.modal`, cubic out), the drag-to-dismiss `PanResponder` settled by release velocity/distance (`motion.swipeCommitThreshold`), and the Reduce Motion crossfade. Older hand-rolled sheets (`CreateSheet`, `ProfileMenuSheet`, …) follow the same shape and are tracked in `docs/phase-02a-modal-contracts.md`. Which presentation fits which purpose: [Presentation patterns](#presentation-patterns).
- **Consistency**: similar actions get similar transitions everywhere — don't invent a one-off animation for a single screen's push/dismiss when an existing pattern already fits.

### Spatial continuity

Vesture does not use true shared-element transitions (e.g. `react-native-shared-element`) — that class of library is fragile and poorly maintained against current Expo/React Navigation versions, exactly the "fragile experimental dependency" this system deliberately avoids. Instead, continuity between a thumbnail and its destination comes from:
- **A real crossfade on the destination image** (`expo-image`'s `transition` prop, `motion.duration.crossfade`/`detail`) so the detail view's image resolves in smoothly rather than popping in.
- **Prefetching the likely-next image** before the user taps through to it (e.g. Home's carousel prefetches every alternative look's image in the background, not just the visible one) so that crossfade has real decoded data to show immediately.
- **A native push transition** (see Navigation patterns) carrying the spatial "this came from that" feeling the slide-from-right animation already provides.

This is the deliberate, simpler substitute the brief's own fallback guidance calls for when true shared-element transitions aren't safely achievable.

### Microinteractions

- Every interactive control acknowledges a touch immediately, with the feedback appropriate to its class (see [Interactive component hierarchy](#interactive-component-hierarchy) below). `components/ui/pressable-scale.tsx`'s `PressableScale` is the standard wrapper: a small opacity dip (`motion.press.opacityActive`) and scale (`motion.press.scaleActive`, 0.98 — never an exaggerated shrink), animated over `motion.duration.touch` on the native thread (`useNativeDriver: true`), so there's no JS-thread work on the gesture path itself. It's a drop-in replacement for a plain `Pressable` whose `style` was a static object — the same style now lands on the wrapped `Animated.View`, so background/radius/padding are unaffected. Layout that positions the control *in its parent* (`flex: 1` in a row, `zIndex`) goes on `containerStyle` instead, which lands on the outer `Pressable`.
- `scaleOnPress={false}` for a control whose hit area must stay visually fixed (a checkbox-style row like `OptionalItemRow`, a segment inside `SegmentedControl`'s track) — opacity feedback still applies.
- Under Reduce Motion, `PressableScale` drops the scale and applies the opacity dip instantly — the touch is still acknowledged, without movement.
- A control entering a loading state never resizes, never shifts neighboring elements, never changes its label's layout — see `PrimaryButton`/`ActionPill`'s `loading` prop (DESIGN.md's "Motion, Loading & Progress" section).
- Touch targets: 44×44pt floor, including icon-only controls.

### Interactive component hierarchy

The standard is **appropriate, consistent** feedback, not one effect everywhere. Every control gets immediate touch feedback, a visible disabled state, an accessibility role/state, and Reduce Motion behaviour. **Scale is not mandatory**: it suits a discrete object you press (a button, an image tile); it is wrong for a control whose geometry must stay fixed (a checkbox, a segment in a track), a text field, a tab, or a precise small action. Full contract and rationale: `docs/phase-02a-interaction-contracts.md`.

| Control class | Component | Press feedback | Why | Role / state |
|---|---|---|---|---|
| Primary / secondary / danger button | `PrimaryButton` | Scale + opacity | A discrete object; the press should feel physical | `button`; `disabled`, `busy` |
| Compact secondary button with icon | `ActionPill` (→ `PrimaryButton size="compact"`) | Scale + opacity | Same as a button | `button`; `disabled`, `busy` |
| Image-led option / garment tile | `SelectorCard`, `StartingPieceTile`, grid tiles | Scale + opacity | An object being picked up; scale reads as "this one" | `button`; `selected` where it selects |
| Checkbox / toggle row | `OptionalItemRow` | Opacity only (`scaleOnPress={false}`) | The tick must not move; the state change is the feedback | `checkbox`; `checked`, `disabled` |
| Segmented control segment | `SegmentedControl` | Opacity only, plus the pill sliding over `motion.duration.selection` | A segment can't change size inside a fixed track; the pill is the selection feedback | `button`; `selected` |
| List / action row (sheet row, settings row, Week row) | `PressableScale` (opacity; scale optional) | Opacity; scale only if the row reads as an object | Full-width rows scaling looks like the whole sheet is moving | `button` (or `link` for navigation) |
| Text input | `TextInput` | None — the caret and keyboard are the feedback | Native focus behaviour; a scale would fight the caret | native |
| Tab bar | React Navigation tabs | None (native) | Tabs switch modes instantly by design | native |
| Small icon action (close, back, ellipsis, inline text link) | `PressableScale` `scaleOnPress={false}`, or raw `Pressable` with a pressed opacity | Opacity only | A 20pt glyph scaling 0.98 is invisible; opacity is what reads | `button` + `accessibilityLabel` (required for icon-only) |
| Gesture surface | `ZoomableImage`, sheets' drag handles, carousels | The gesture itself (the content follows the finger) | Tap feedback would conflict with pan/pinch recognition | per surface |
| Native control | `Switch`, system alerts, share sheets | Native | Never restyle; never add a duplicate haptic | native |

**Raw `Pressable` stays legitimate** where `PressableScale` would be wrong, not just unconverted: (1) gesture-driven surfaces, where an animated wrapper would intercept or fight a pan/pinch responder; (2) specialised interactions with their own feedback (a backdrop tap-to-dismiss, a `Text` link inside a sentence, a press-and-hold control); (3) a genuine performance reason, e.g. hundreds of cells in a virtualised list where one more animated node per cell costs frames. A raw `Pressable` still needs a role, a label if icon-only, and a visible pressed state (`style={({ pressed }) => …}` with `motion.press.opacityActive`). The ~300 raw `Pressable`s in the app are *not* all defects; they are migrated per screen in Phase 02B onward, not mechanically.

**Disabled**: one resting opacity, `motion.press.opacityDisabled` (0.5), static, plus `accessibilityState.disabled`. `PressableScale` already skips feedback while disabled.

**Haptics in primitives**: none by default. Primitives don't fire haptics on press; a call site fires a named `lib/haptics.ts` haptic at a meaningful moment (see below).

**Reduce Motion** is handled inside the primitives through the shared `hooks/use-reduce-motion.ts` hook: `PressableScale` drops scale and makes opacity instant, and `SegmentedControl` snaps its pill instead of sliding it.

### Haptics

`lib/haptics.ts`'s named vocabulary (`hapticSwipeLike`/`hapticSaveSuccess`/`hapticDelete`/etc.) — fire-and-forget, never something a flow waits on. Reserve haptics for meaningful moments: confirming today's outfit (`hapticSaveSuccess` on Home's "Wear this"), a successful save, a swipe-driven selection, a destructive action taking effect. Never fire one for an ordinary tap, a navigation event, or an animation cycle completing — and never duplicate a haptic a native component (a native `Switch`, a system alert) already provides on its own.

### Gesture quality

- Horizontal gestures (Home's hero carousel) and vertical scrolling must not fight each other — the carousel is a horizontal `pagingEnabled` ScrollView nested inside the screen's vertical ScrollView, which React Native already arbitrates correctly as long as neither hijacks the other's responder.
- A sheet's own drag-to-dismiss (`PanResponder`, as in `CreateSheet`) only claims the gesture once a real downward drag starts (`gs.dy > 8 && gs.dy > Math.abs(gs.dx)`), so it doesn't compete with a tap or a vertical scroll inside the sheet's own content.
- A released gesture settles based on real motion (distance + velocity: `motion.swipeCommitThreshold`, a velocity check), not a single fixed distance threshold — the interaction should never feel like the user is fighting the app.
- Interruptible wherever practical: a new press-in before a previous release animation finishes should still register cleanly (the animated value is the same shared `Animated.Value` either way, not a one-shot animation that blocks further input).

### Accessibility

- `AccessibilityInfo.isReduceMotionEnabled` (shared hook: `hooks/use-reduce-motion.ts`'s `useReduceMotionEnabled`) — the shared primitives check this and collapse to an instant/static equivalent; essential transitions (navigation push/pop, sheet present/dismiss) keep working, just without the extra flourish layered on top. This is built into the primitives themselves, not left to each call site to remember. **Covered today (Phase 02A, verified in code):** `VestureOrbit` (rotation), `VestureSignature` (pulse), `SkeletonBlock` (breathe), `PressableScale` (press scale), `SegmentedControl` (pill slide), `BottomSheetModal` (slide → crossfade), `ZoomableImage` and the Immersive Outfit Viewer (chrome/zoom), `ZoomHintOverlay`. **Not yet covered:** the hand-rolled sheets that predate `BottomSheetModal` (`SelectionSheet`, `CreateSheet`, `ProfileMenuSheet`, `WeekDayActionsSheet`, `SourcePickerSheet`, `ImmersiveViewerDetailSheet`, …) and `ToastProvider`. They pick it up as each one converts (`docs/phase-02a-modal-contracts.md`). A new animation must not join the uncovered list.
- VoiceOver, Dynamic Type, and focus management are unaffected by any of the above — motion is additive polish, never load-bearing for understanding the interface.

### Prohibited patterns

- A blanket custom navigation `animation` override (e.g. 'fade' for every push) that fights the native swipe-back gesture's own feel.
- Exaggerated bounce, overshoot, or elastic spring configs on ordinary UI (reserved for nothing in this system — even a sheet settling uses `motion.spring.standard`/`.gentle`, both overshoot-free).
- A fragile experimental shared-element-transition dependency chasing a visual effect the simpler crossfade+prefetch approach already covers adequately.
- Concealing a real performance problem (dropped frames, a slow synchronous calculation) behind a longer or fancier animation instead of fixing the underlying cause.
- Haptics on every tap, every navigation event, or every animation cycle.

## Motion, Loading & Progress

Vesture's loading experience is a deliberate extension of the brand, not a default inherited from React Native or a component library — the vermilion dot that ends the wordmark is the same one that travels the Orbit and occasionally marks progress. Precise, quiet, continuous, restrained: **even waiting should feel designed.**

### Vesture Orbit

`components/ui/vesture-orbit.tsx`'s `VestureOrbit` is the branded loading indicator — a thin neutral track (1pt) with a single Swiss Vermilion dot (4–6pt, scaled to the indicator size) traveling clockwise at a constant linear speed, evoking a Swiss railway clock's second hand. No gradients, shadows, glow, or trailing particles.

| Size | Diameter | Use |
|---|---|---|
| `small` | 16pt | Inline actions, buttons |
| `standard` | 24pt | General loading states |
| `large` | 40pt | Image generation, immersive processing |

Motion: 1500ms per revolution, linear easing, constant angular velocity, no bounce/acceleration, no visible seam between loop cycles. Built from plain `View`s (a ring via `borderWidth`+`borderRadius`, a dot via a small filled circle), rotated with the core `Animated` API — deliberately **not** `react-native-svg`, even though `AppIcon` already uses it elsewhere: Orbit is used inside widely-shared primitives (`PrimaryButton`, `ActionPill`, `GeneratedSketchPanel`) that tests render for real rather than always mocking, and this project's vitest setup can't transform `react-native-svg`'s source. Reduce Motion collapses it to a static dot (no rotation) rather than removing it — the indicator itself still communicates "this is loading" via its presence and the accompanying label.

`color` defaults to `theme.colors.brandAccent` but accepts an override — **always pass the themed text/ink color inside an ordinary button or control** (per the Signature accent color rule: buttons stay monochromatic), and leave it at the vermilion default for standalone status indicators (a panel's own loading state, a Stylist "considering" indicator).

### Vesture Signature

`components/ui/vesture-signature.tsx`'s `VestureSignature` is the branded full-screen treatment for **application initialization only** (`BrandSplash`) — not a general-purpose spinner. The `vesture` lettering is completely static (no scale, bounce, or movement); only the vermilion period pulses (opacity 35%–100%, ~1800ms per cycle, ease-in-out). No spinner beneath it — the pulse alone is the signal. **No loading copy either** (Phase 02A): `BrandSplash` takes no message prop. It used to cycle three status lines every 2200ms ("Loading your Vesture workspace." → "Checking your saved profile." → …), which broke the no-rotating-messages rule below. Each of the three `BrandSplash` instances the launch sequence passes through (`app/index.tsx`, then `app/(app)/_layout.tsx`, then that layout's shrink overlay) also had its own set, so even one fixed line per instance would change text in front of the user. If startup ever genuinely needs words, use one line from the loading-language table, identical in every instance, and never a list. `BrandSplash`'s background is theme-aware: the lettering follows the active `text` colour, so a hard-coded light background would hide it in Dark. Respects the native splash-screen handoff (see [Wordmark](#wordmark)) and never artificially prolongs startup to show the animation — it only ever appears for as long as the app is actually still initializing.

### Vesture Linear

`components/ui/vesture-linear.tsx`'s `VestureLinear` is the horizontal progress indicator — a thin (2pt) neutral track, a crisp vermilion fill, minimal corner rounding (a deliberate departure from the rest of the app's pill-shaped bars: this one reads as a precise measurement, not soft chrome). Determinate when a real `progress` (0–1) is passed; indeterminate (a short vermilion segment sweeping the track) when it isn't. **Never fabricates a percentage or simulates completion** — a caller either knows real progress or it doesn't.

### Skeletons

`components/ui/skeleton.tsx`'s `SkeletonBlock` (a neutral placeholder matching the exact dimensions of the content it stands in for) and `SkeletonOutfitCards` (a Lookbook-shaped composition built from it) replace a spinner/message panel for image-led, known-shape content — the Closet grid, the Looks/Lookbook lists. An exceptionally subtle opacity breathe (never a shimmer sweep or animated gradient), collapsing to fully static under Reduce Motion. Nothing shifts when the real content arrives because the placeholder already occupies the real shape.

### Loading hierarchy

Different operations get different treatments — never replace every wait with the same large branded animation:

| Experience | Treatment |
|---|---|
| Application initialization | Vesture Signature |
| Quick network requests | Small or Standard Orbit (`LoadingState`) |
| Button processing | Small inline Orbit (`PrimaryButton`/`ActionPill`'s `loading` prop) |
| Outfit generation/visualization | Large Orbit + editorial heading, within the image canvas (`GeneratedSketchPanel`'s large mode) |
| Garment/paired-item sketch generation | Orbit within the image frame, no text (`GeneratedSketchPanel`'s compact mode) |
| Closet loading | Neutral skeleton grid (`SkeletonBlock`) |
| Lookbook loading | Image-proportioned skeleton cards (`SkeletonOutfitCards`) |
| Photo uploads | Vesture Linear with real progress |
| Wardrobe analysis / travel wardrobe generation | Orbit + contextual message |
| Stylist processing | Small Orbit (the vermilion dot alone) + contextual message |
| Pull to refresh | Native refresh behavior |

### The outfit generation experience

`GeneratedSketchPanel`'s large-mode pending/loading state **is** the generation experience for tier results, trip days, and closet-generated outfits — not a separate modal. It preserves the eventual image's exact canvas (same `minHeight`/border/radius the ready image will occupy, so nothing shifts when it arrives): a Large Orbit, a concise `itemTitle`-weight heading ("Visualizing your outfit."), optional `secondaryBody` supporting text, no enclosing card beyond the canvas itself. When the image becomes available, `expo-image`'s `transition` prop crossfades it in over ~250ms (the 200–350ms range) — both `GeneratedSketchPanel` and `RemoteImagePanel` use real `expo-image`, not RN's bundled `Image`, specifically so this crossfade exists.

### Loading language

Concise, present-tense, editorial, ending in a period — never a rotating list of unrelated messages (a progress bar or Orbit already communicates "still working"; rotating text doesn't make it faster, it just performs motion). A handful of approved examples:

| Operation | Message |
|---|---|
| Outfit generation | Creating your look. |
| Outfit visualization | Visualizing your outfit. |
| Build from closet | Exploring your wardrobe. |
| Stylist consultation | Considering your style. |
| Wardrobe analysis | Reviewing your wardrobe. |
| Garment/paired-item sketch | Visualizing your piece(s). |
| Product import | Adding to your closet. |
| Travel planning | Curating your travel wardrobe. |
| Purchase evaluation ("Does it work?") | Considering the possibilities. |
| Weekly outfit planning | Planning your week. |

**Prohibited**: "Processing request…", "Please wait…", "Loading AI response…", any "magic is happening"/enthusiastic-AI-assistant voice, technical terminology that exposes implementation details, and a rotating array of otherwise-unrelated messages whose only purpose is to create an impression of progress (the exact anti-pattern this replaced — a 27-entry joke-message array previously shown during real outfit generation).

### Button processing states

A processing button **never resizes** — the same `minHeight`/padding apply whether idle or loading. `PrimaryButton`'s `loading` prop (and `ActionPill`'s matching one) adds a `small` Orbit beside the label (in place of the leading `icon`, if there is one) rather than replacing the button's content or changing its dimensions; both also set `disabled` automatically to prevent duplicate submissions, and `accessibilityState={{ busy: loading }}` for VoiceOver. The label itself still changes to communicate state (e.g. "Saving" instead of "Save profile") — drop the trailing ellipsis once there's a real visual Orbit doing that job; the text doesn't need to perform activity too.

### Error and recovery

Same attention as the happy path — a blank screen or a silently-endless spinner is a finding, not acceptable filler.

- **Empty**: state the situation plainly, offer the one obvious next action — never a decorative illustration standing in for real content, and never silence.
- **Components**: `components/ui/empty-state.tsx`'s `EmptyState` (no card, left-aligned) and `components/ui/error-state.tsx`'s `ErrorState` (`onRetry` → a primary "Try again" with any `actionHref` demoted to secondary beneath it; `failedDetail` → `metadata` fine print). Both new props are optional, so a call site opts in when it has a real retry or a real reason.
- **Error/failed**: state what happened in plain language; when a real underlying reason is available (`GeneratedSketchPanel`'s `failedDetail` pattern), show it as fine print rather than hiding it behind a generic message. Always offer retry where retry is meaningful. Never show an indefinite loading state once an operation has actually failed, stalled, or timed out — distinguish loading/success/failure/cancellation/retry as real, distinct states driven by the operation's actual status, never by an arbitrary timer alone.

### Accessibility

- Reduce Motion: continuous rotation (Orbit) and opacity pulse (Signature) both collapse to a static state — the indicator's presence plus its label still communicate "loading," just without the animation. This is built into the shared components themselves, not left to each call site.
- VoiceOver: Orbit carries `accessibilityRole="progressbar"` and a label; don't announce every animation cycle, only the operation's actual state changes (started, progressed meaningfully, finished, failed).
- Color is never the only channel — a vermilion Orbit dot or Linear fill is always paired with real content (a label, a percentage, a changing image) that communicates the same state without relying on color perception alone.
- Cancellation/retry controls, where an operation genuinely supports them, are real buttons with real accessibility labels — never a bare icon with no label.

## Immersive Outfit Viewer

The Editorial Realism illustrations are Vesture's most distinctive asset — any screen that displays a complete outfit illustration (not a single closet-item photo) makes it tappable into one reusable full-screen viewer, rather than each screen building its own lightbox. Build on this, improve it in place; never build a competing one.

**Components**: `components/ui/immersive-outfit-viewer.tsx` (the full-screen `Modal` + its own nested `SafeAreaProvider`), `components/ui/zoomable-image.tsx` (per-look gesture + display surface), `components/ui/zoom-hint-overlay.tsx` (the pinch-to-zoom discovery hint — see "Gesture discoverability" below), `components/ui/immersive-viewer-detail-sheet.tsx` (the swipe-up preview + navigation sheet), `lib/immersive-viewer-layout.ts` (the pure layout math, regression-tested — see "Safe area" below), `lib/immersive-viewer-navigation.ts` (the pure "Outfit details" dismiss-vs-push decision, also regression-tested — see "Bidirectional navigation" below). Opened from anywhere via `contexts/immersive-viewer-context.tsx`'s `useImmersiveViewer().open({ looks, initialIndex })` — never render the viewer component directly.

**Entry seam**: `GeneratedSketchPanel` and `RemoteImagePanel` both take an optional `onPressImage` (+ `imageAccessibilityLabel`) — set only when `onPressImage` is passed, so every other call site (and every non-ready status) is unaffected. The entire illustration (the whole panel) is the tap target, no separate fullscreen button or menu action. The wrapping control always stops touch propagation, so it's safe to use even when the panel is itself nested inside another `Pressable`/`Link` (e.g. a Week row that otherwise navigates to tier detail — tapping the thumbnail opens the viewer, tapping the rest of the row still navigates). A screen with more than one look currently on screen (Results, Looks/Lookbook, Home's carousel) builds the full `ImmersiveViewerLook[]` once (so swiping inside the viewer can move between all of them) and gives each card an `onViewImage` callback that opens the viewer at the right index — a card never builds the collection itself, since it only knows about its own look. This is the SAME component/seam used by every entry point (Home, Week, Looks/Lookbook, Travel Planner, Results, Tier Detail) — there is no screen-specific fullscreen-viewer implementation anywhere.

### Safe area

This is non-negotiable. React Native's core `Modal` presents into its own native window on iOS — a separate native surface from the one the app's root (expo-router-provided) `SafeAreaProvider` measures. Calling `useSafeAreaInsets()` from a component that is merely a *React* descendant of that outer provider but *mounted inside the Modal* is a documented `react-native-safe-area-context` gotcha: the value it returns cannot be trusted for this presentation context. The fix — per that library's own guidance for exactly this scenario, not a guess — is a **second, nested `<SafeAreaProvider>` mounted inside the Modal's own content**. `ImmersiveOutfitViewer` renders only the `Modal` + that nested provider; a separate inner component (`ImmersiveOutfitViewerBody`) is the one that calls `useSafeAreaInsets()`, as a child of that nested provider.

- Each inset value is read and applied **exactly once**: `insets.top` as the header's own `paddingTop` (plus 8pt breathing room), `insets.bottom` as the footer's own `paddingBottom` (plus a small fixed margin). No `<SafeAreaView>` is layered on top of that — doing so would double-count the same inset.
- Never a hardcoded status-bar height, never a percentage of screen height — only the real, measured `useSafeAreaInsets()` value, so this holds correctly across every iPhone's safe-area geometry (Dynamic Island, notch, Home-button) without a device-specific branch.
- `lib/immersive-viewer-layout.ts`'s `computeDisplayBoxRect`/`estimateHeaderHeightFallback`/`estimateFooterHeightFallback` are regression-tested directly (`lib/__tests__/immersive-viewer-layout.test.ts`) against representative Dynamic Island/notch/Home-button inset values, asserting the display box never starts above the top inset and never extends past the bottom inset — this is what actually prevents a regression back to controls sitting under the status bar, since full component rendering isn't possible under this project's test setup (see that test file's own header comment).

### Viewport architecture — three regions

**A. Top controls** — a header `View` whose real height is *measured* via `onLayout` (never assumed), pinned to the top with `paddingTop: insets.top + 8`: a close control (left), a discreet `01 / 02` position indicator (center, Switzer, only with >1 look — never rendered as an empty control with a single look), and a favourite/menu cluster (right, only when the caller provides them).

**B. Illustration canvas** — the "display box": sized to sit exactly between the header's and footer's *measured* heights when chrome is visible, and to fill the entire page when chrome is hidden (see "Two viewing modes" below). The illustration is always `contentFit="contain"` within this box, centered, at its own real aspect ratio — never stretched, never `cover`-cropped to force a fill. Some aspect ratios leave visible canvas above/below the artwork; that's accepted as a deliberate composition, not disguised.

**C. Bottom controls** — a footer `View`, also measured via `onLayout`, pinned above the bottom with `paddingBottom: insets.bottom + spacing.sm`: the outfit's title/subtitle (when available) and a prominent "Outfit details" label with a `chevron-right` glyph — a single tap navigates directly to that look's canonical Outfit Details screen (see "Bidirectional navigation" below), not a sheet reveal. Always rendered — "Outfit details" is a permanent, one-tap action on every look, not conditional on whether that particular look happens to carry extra caller-supplied data.

The display box is implemented as an *animated absolute rect* (`zoomable-image.tsx`'s own header comment explains why), not a literal CSS flex column — it needs to resize in lockstep with the chrome fade entirely on the UI thread, which a flex re-layout driven by React state can't do as smoothly. The header and footer's own positions are independent, inset-derived constants; the display box's rect is computed purely from those two measured heights plus the live `chromeProgress` value, never from a static screen-dimension guess.

### No blur, no gradient

The canvas is a **single flat color**: `theme.colors.viewerCanvas` (`#FAFAF8` in **both** light and dark app mode — see `constants/theme.ts`'s comment). The illustrations are rendered on a near-white studio backdrop in both appearances, so this reads as a continuation of the artwork rather than a sharp-edged rectangle in a void, including in dark mode (inverting it would also violate "never recolour the illustration itself"). An earlier version of this viewer attempted to soften the inevitable top/bottom canvas bands with a heavily blurred, enlarged copy of the same illustration behind it — this was removed outright per design direction, not replaced with any other decorative treatment (no gradient, no translucent surface, no artificial depth effect). The illustration's own pixels are never filtered/tinted/inverted/blurred by the viewer.

Older, pre-"Vesture Editorial Realism" illustrations that carry a warm parchment/aged-paper background of their own will show a visible (not hidden) seam against this flat near-white canvas — accepted as a known, deliberate trade-off rather than attempting per-image adaptive background sampling, which would need real pixel access to the generated asset (not available client-side without a new native dependency) and risks exactly the "visible color shifts, performance problems, unexpected saturated colours" this section's own brief warns against. If this is revisited, the sampling would need to happen *once, server-side, at generation time* (where `sharp` — see the item-sketch quality-check work — already has real pixel access), not per-render on-device.

### Two viewing modes

**Mode A — controls visible** (the default on open): the three regions above, all visible, illustration sized to the canvas between them.

**Mode B — pure immersive viewing** (a single tap on the illustration): the header and footer fade out (`chromeOpacity`, core `Animated`) while the illustration's display box simultaneously grows to fill the full page (`chromeProgress`, a Reanimated shared value driving `zoomable-image.tsx`'s `displayBoxAnimatedStyle`) — both over `motion.duration.crossfade` (220ms, inside the 180–250ms range this section calls for). Tapping again reverses both. Neither transition remounts or reloads the `<Image>` — only the box wrapping it resizes; the user's own pinch/pan/zoom state (a separate, untouched set of shared values one layer further in) is preserved exactly as it was. Reduce Motion collapses both to an instant snap (duration 0) rather than skipping the mode change outright, since visibility/sizing here is functional, not ambient.

### Controls

**Icons**: `ChromeButton` — a 44×44pt accessible touch target with a restrained ~22pt visible icon and **no filled circular background**. "A large touch target is not a requirement for a large visible circular container." Legible by construction: chrome only ever sits over the flat canvas in Mode A (the display box never extends under the header/footer region when chrome is visible), never over unpredictable illustration content, so a heavy translucent scrim was chrome weight the design never actually needed. Icon color is fixed (`#1C1C1E`/`#6E6E73`, matching `lightTheme`'s own text/mutedText) regardless of the app's light/dark mode, since it's read against the canvas's own fixed near-white tone, not the surrounding app theme.

**Footer**: concise Switzer typography only — title (medium weight), subtitle/occasion (muted, smaller), "Outfit details" label + a small `chevron-right` glyph. No card, no heavy overlay, no explanatory paragraph.

### Detail + actions sheet

`ImmersiveViewerDetailSheet` is a **light preview + navigation launcher**, reachable by swipe-up or the header's "..." button — not a second, competing rendering of Outfit Details. Hierarchy: concise editorial title → subtitle/occasion → a prominent "Outfit details" row (the same navigation action the footer offers, for when the sheet was reached without using the footer) → the caller's own contextual actions (e.g. "Wear this," "Save outfit" — no "Actions" eyebrow heading above them, their presence as a list already reads as actions) → the stylist's note, as a progressive-disclosure excerpt (`StylistsNote`'s own first-sentence-plus-"Read more" behavior — see "The Anatomy of a Look"). The sheet used to also render the full garment grid (`PiecesGrid`) inline — removed: it meant the app had two different, disconnected "see the pieces" experiences with no link between them, which is exactly the fragmentation "Bidirectional navigation" (below) exists to fix. Built on the same core-`Animated` + `PanResponder` drag-to-dismiss convention as `CreateSheet`/`ProfileMenuSheet` (not Reanimated) — it's a content sheet, not the continuous gesture surface, so it matches every other sheet in the app rather than introducing a second pattern. `lib/immersive-viewer-helpers.ts`'s `buildViewerDetailFromRecommendation` builds the title/subtitle/stylist fields from a `LookRecommendation` — the title reuses the same deterministic `buildEditorialOutfitTitle` the canonical Outfit Details screen itself uses (never the full, sometimes-sentence-length AI title repeated a second time, and never a second AI call to shorten it).

### Bidirectional navigation

The Immersive Outfit Viewer and the canonical Outfit Details screen (`LookResultCardView` — "Canonical Outfit Details" above) are two complementary presentations of the same outfit, not two separate features — moving between them has to feel effortless in both directions.

**Into the viewer**: the entry seam above already covers this — the whole illustration, everywhere it appears, is one tap into the viewer.

**Out of the viewer, to Outfit Details**: three equally valid entry points reach the exact same action — the footer's "Outfit details" row (one tap, no intermediate sheet), the sheet's own "Outfit details" row (reached via swipe-up or the ellipsis menu), and the ellipsis menu itself as an indirect path (it opens the sheet, which then offers the same action). All three call the same handler (`ImmersiveOutfitViewerBody`'s `handleOutfitDetails`) — there's exactly one way this decision is made, not three independent implementations that could drift.

**Preventing duplicate screens — the actual rule** (`lib/immersive-viewer-navigation.ts`'s `resolveOutfitDetailsDestination`, regression-tested directly): a viewer session that was opened FROM a screen that already shows the current look's full Outfit Details (Results, Tier Detail, a Travel Planner day card — each passes its own look id(s) as `OpenOptions.openedFromLookIds` when it calls `useImmersiveViewer().open()`) just **dismisses** the viewer — the real screen is already there, behind the modal. A viewer session opened from a thumbnail-only screen with no inline breakdown (Home's hero, Week's day row, Looks/Lookbook's saved-outfit cards — each passes a `detailHref` on the relevant `ImmersiveViewerLook` instead) **navigates** to that look's own canonical Outfit Details route (reusing the exact same href the screen's own thumbnail/title already links to — never a second, parallel href-building path). If the user swiped to a *different* alternative while the viewer was open, the decision is re-evaluated against whichever look is CURRENTLY showing, not the one that opened the session — swiping from a details screen's own look onto a sibling alternative correctly switches from "dismiss" to "navigate to the sibling's own details," never leaving you looking at the wrong outfit's details screen. A look with neither signal wired degrades safely to "dismiss" — never a crash, never a dead button.

Navigation itself only ever happens after the viewer's own close animation has genuinely finished (`handleClose`'s `afterClose` callback, run from the animation's `finished` completion, never eagerly) — one coordinated close-then-navigate motion, never two competing animations stacked on top of each other, never a stray blank frame.

**Preserving context**: the outfit identifier, source, current alternative selection, and every piece of real data the screen underneath already has (closet matches, stylist commentary, saved/unsaved state) are never recomputed or refetched by this navigation — "dismiss" reveals the exact already-rendered screen state behind the modal, and "navigate" reuses the same route-building helper (`buildTierHref`, etc.) the originating screen's own link already used, carrying the same request/recommendation data through route params exactly as that screen's own direct link always has. No new outfit record, duplicate generation request, or AI call is triggered by opening either experience or moving between them — zero incremental cost, by construction (see "Zero incremental AI cost, by construction" above, which this navigation work doesn't touch).

### Gestures

(`ZoomableImage`, via `react-native-gesture-handler` + `react-native-reanimated` — both already-installed deps, not new ones):
- Single tap toggles between the two viewing modes above. Double-tap toggles fitted ↔ enlarged (2.5×, centered on the tap point). Pinch zooms continuously (clamped 1–4×); pan explores the image once zoomed.
- Horizontal swipe-between-looks is the **native paging `ScrollView`**, not a hand-rolled gesture — `ZoomableImage`'s own pan only claims a drag once it's clearly vertical (`activeOffsetY`/`failOffsetX`), so the two never fight over the same touch. While any page is zoomed, the ScrollView's `scrollEnabled` is turned off so panning the zoomed image doesn't also page, and a user exploring a zoomed image can't accidentally trigger the swipe-down dismiss (the vertical-swipe branch only evaluates at resting zoom).
- At resting zoom, swipe up reveals the detail sheet; swipe down dismisses the viewer. Both are real `onEnd` commits (distance + velocity thresholds), not swallowed by the zoom/pan gesture.
- Accessible alternatives: a `toggleZoom` accessibility action (VoiceOver equivalent of the double-tap), and `increment`/`decrement` accessibility actions for next/previous look — no visible arrow chrome, but the equivalent action still exists for VoiceOver. The close button and footer affordance are always real, labeled, reachable controls — never gesture-only.

### Gesture discoverability

The viewer supports pinch-to-zoom, but nothing about the illustration itself visually hints at that until a brief, wordless animation demonstrates it — **show, don't explain**: no tutorial screen, no tooltip, no onboarding dialog, ever.

**`ZoomHintOverlay`** (`components/ui/zoom-hint-overlay.tsx`, timing constants in `lib/zoom-hint-timing.ts` — pure, regression-tested directly against the spec's own duration range): two diagonal arrows, close together near the illustration's optical center, pointing opposite directions (upper-right / lower-left, the same 45°/225° axis) — they move apart along that axis and fade away, a wordless demonstration of the pinch-open motion. Fade in (200ms) → move outward (650ms) → brief hold (150ms) → fade out (500ms), exactly 1.5s total, `Easing.out(Easing.cubic)` on the outward travel — smooth deceleration, never bouncy or mechanical. **White** linework (32pt arrows, 2.25pt stroke, 28pt outward travel, 0.95 peak opacity — a real, on-device-reported revision from an earlier, smaller/darker/lower-opacity version that read as barely visible) with a thin, subtly-translucent dark halo stroke drawn behind each line purely for contrast against a light illustration — not a border, card, badge, or shadow, just enough to stay legible regardless of what's directly behind it. No circle/card/badge/text/particles/glow/gradient/blur, and never a dark overlay over the artwork.

**Position — the display box's own center, exactly**: `contentFit="contain"` always centers its scaled content within its box on both axes, regardless of the image's own aspect ratio relative to the box — so the box's geometric center IS the illustration's optical center, by construction, with no natural-image-dimension lookup needed. The caller (`ImmersiveOutfitViewerBody`) passes the exact same `headerHeight`/`footerHeight`/`width`/`height` values it already measures for `ZoomableImage` itself — the hint is correctly positioned for every aspect ratio, every iPhone size, and every safe-area inset automatically, for free, rather than through a second measurement path.

**Lifecycle — once per viewer session, never replayed**: the hint begins only after the viewer's own entrance "bloom" animation has genuinely finished (chained off that `Animated.parallel(...).start(({finished}) => ...)` callback, never layered on top of it), and plays exactly once because `ImmersiveOutfitViewerBody` itself only mounts once per `open()` call — the context unmounts the whole viewer tree on close and remounts fresh on the next open, so there is no separate "already played" flag to maintain or to forget to reset; a swipe between looks, a sheet toggle, or an ordinary re-render all happen without remounting this component, so none of them can accidentally replay it. The illustration itself never moves, resizes, or is cropped by this — the overlay is purely decorative, drawn on top.

**Cancellation on real interaction**: the moment the user does something real with the image — a tap (chrome toggle), a pinch or pan beginning (`ZoomableImage`'s new `onGestureBegin` prop, fired from each gesture's own `.onBegin()`, before any zoom threshold is crossed), a horizontal swipe starting (`ScrollView`'s `onScrollBeginDrag`), a swipe up/down — the hint fades out early (200ms) rather than finishing its sequence. This is a best-effort, generously-signaled cancellation, not a guarantee of sub-frame responsiveness to the exact gesture-recognizer internals; it doesn't need to be stricter than that, because the overlay is `pointerEvents="none"` end to end — it never intercepts a touch, never blocks pinch/double-tap/pan/horizontal browsing/dismissal, regardless of its own animation state.

**Accessibility**: Reduce Motion replaces the moving animation with a brief static affordance — the arrows appear already at their outward resting position and simply fade in (200ms) then out (500ms) after a short hold, no translation at all. The hint carries no `accessibilityLabel`/`accessible` props of its own, so VoiceOver never announces it — it's supplementary, never required to operate the viewer, and the real zoom functionality already has its own `toggleZoom` accessibility action regardless of whether this hint ever plays.

### Transition (open/close)

A coordinated fade+scale "bloom" (`motion.duration.detail`, `Easing.out(Easing.cubic)`) rather than a literal measured-rect shared-element morph. A true shared-element transition was deliberately not attempted — the same reasoning as [Spatial continuity](#spatial-continuity): no shared-element library is installed, adding one for this alone would be a fragile dependency against this stack, and reliability takes precedence over animation complexity. Dismissal reverses the same fade+scale, including when triggered by swipe-down instead of the close button.

### Performance

Reuses the app's existing `expo-image` caching/prefetch and `VestureOrbit` loading indicator (shown while the full-resolution image is still decoding) rather than any new image pipeline. Pinch/pan/zoom-reset and the Mode A/B display-box resize all run on the UI thread (`useNativeDriver`/Reanimated worklets) — no JS-thread work on the gesture or chrome-toggle path itself.

**Not yet done** (see `docs/design-migration-tracker.md`): a true measured shared-element transition (see Transition above — a deliberate reliability-first substitution, not an oversight); wiring into Purchase Evaluation / Check-a-Piece screens (pending a review of whether those screens show a complete outfit illustration or a single garment); a dedicated chrome-level favourite toggle for every entry point (several screens' "save" semantics are one-way, so a bidirectional heart icon would misrepresent them — those expose "Save outfit" as a sheet action instead); per-image adaptive canvas-color sampling for older illustrations (see "No blur, no gradient" above).

## Iconography

**Hugeicons Free (Stroke Rounded) is Vesture's preferred source for any new icon need going forward** — a consistent, well-maintained, MIT-licensed outline family, already adopted for "The Anatomy of a Look"'s garment-category illustration library (see below). Prefer it over hand-drawing a new icon or reaching for another source; supplement with Tabler Icons (also MIT) only when Hugeicons genuinely has no suitable asset for a specific need, as happened for the garment illustrations' `jacket` category.

**The existing `components/ui/app-icon.tsx` (Streamline 3.0 free, CC-BY-4.0) remains the app's general-purpose UI icon set as-is** — navigation, buttons, status, weather, and every other non-garment icon throughout the app. This pass did not attempt a wholesale replacement of that existing icon set; doing so correctly (confirming a Hugeicons equivalent exists and reads consistently for every one of `AppIconName`'s ~50 icons, then updating every call site) is a larger, separate, mechanical-but-visually-risky migration, not something to fold into a design-presentation pass without its own dedicated review. When a *new* general-purpose UI icon is needed going forward, add it to `AppIcon` sourced from Hugeicons rather than Streamline, so the set converges over time rather than mixing a third source in ad hoc.

**Bundling discipline**: never add an icon-library npm dependency for a handful of icons. Both Hugeicons and Tabler icons are embedded as individual, hand-picked `react-native-svg` path data (see `GarmentCategoryIllustration.tsx`), the same pattern `AppIcon` already established — no runtime network dependency, no AI-generation cost, and the per-icon MIT attribution these two families require is documented once in `docs/licenses/THIRD_PARTY_ICON_LICENSES.md` rather than scattered as comments.

## The Anatomy of a Look

A single, reusable outfit-breakdown experience — "Craft Pass 02" — replacing each screen's own bespoke rendering of an outfit's constituent pieces and stylist rationale. Built from the same `LabeledPiece[]` every outfit surface already computes (`buildLabeledPieces`, `buildTripDayLabeledPieces` — `lib/outfit-piece-display.ts`); no new closet-matching or piece-resolution logic, only a shared, editorial presentation of data that already exists.

**Components** (`components/outfit-anatomy/`): `PiecesGrid` ("The pieces." section), `GarmentTile` (one grid cell), `SuggestedPieceSheet` (a suggested/not-owned piece's own minimal detail view), `StylistsNote` ("The stylist's note." section). `lib/outfit-anatomy.ts`'s `AnatomyPiece` type + `buildAnatomyPieces()`/`isEntirelyOwned()` are the shared data layer.

**Hierarchy** — illustration, then title/context, then the pieces, then the stylist's note, then actions. `PiecesGrid` always renders before `StylistsNote` at every call site: the user sees the outfit's composition before being asked to read about it.

### The pieces.

A disciplined **two-column** editorial image grid, always — a prior pass's piece-count-based 3-column switch was reverted; it left garment names truncated and illustrations too small at typical outfit sizes, and two columns reads better at every piece count this app actually generates. A discreet item count (plus, when useful, one closet-match summary — "7 pieces · 4 closet matches") sits beside the section title, replacing a separate "From your wardrobe" row. Each tile shows the garment's real image (or a monochrome category illustration — never a fabricated photo, see "Closet-first garment imagery" below), a concise display name (see "Editorial Copywriting" below — wraps onto two lines rather than truncating with an ellipsis; the full original AI recommendation or wardrobe item name is never altered, only shortened for this one display), and one combined metadata line: brand + provenance together ("Lindbergh · Closet match"), not two stacked captions saying overlapping things. No color swatch beside the name — the garment's leading color word in its own display name, plus the image itself, already carry that information; a swatch there was redundant. Nothing else from the wardrobe schema is reproduced in the grid — further detail belongs in the piece's own detail view (below).

**Grid layout, concretely** (`PiecesGrid`): two explicit paired rows (`flexDirection: 'row'`, two `flex: 1` cells with a `gap` between them), never a single `flexWrap: 'wrap'` container of percentage-width (`flexBasis: '48.5%'`) tiles. The wrap-based version was a real, on-device-reported bug: two ~48.5%-wide tiles plus a main-axis `gap` between them sums to just over 100% of the row's width, so the wrapping container silently pushed every second tile onto its own row — each tile correctly rendered at roughly half-width, but always alone, leaving the other half of the screen empty. Explicit paired rows have no such arithmetic to get wrong. An odd final piece (e.g. an anchor-plus-one-more-piece outfit) gets an invisible `flex: 1` spacer in the empty cell, so it still occupies an ordinary half-width grid position rather than stretching full-width or needing an otherwise-empty row of its own — this is also what gives the anchor/"Starting piece" a normal grid position, since it's simply the first item in the same paired-row sequence as everything else.

**Illustration/photo proportion**: a real photo fills its tile's canvas via `contentFit="contain"`; a monochrome category illustration is explicitly sized to roughly 56% of the same canvas via its own percentage-sized wrapper (`GarmentTile`) — large enough to read as a genuine catalogue entry, not a small icon floating in empty space, but not so large or heavy-stroked that it reads as an oversized navigation icon rather than an editorial placeholder (a real, on-device-reported regression from an earlier, bolder-stroked version — see "Closet-first garment imagery" below for the current line weights). An illustration tile's canvas is a visibly distinct `subtleSurface` neutral grey (a real photo's canvas stays `card`), so the two sources still share identical dimensions/geometry while being honestly distinguishable as a photo vs. a placeholder.

**Image containment**: every tile is `contentFit="contain"` — the same discipline established for the item detail sheet and the earlier item-sketch clipping fix. A garment's sleeves, hems, handles, or soles are never cropped to fill a tile.

**Garment provenance — three concepts, kept distinct**: garment *role* (is this the anchor/"Starting piece" — rendered as a small, sentence-case, `brandAccent`-colored caption, never an uppercase eyebrow treatment), *ownership* (is there a real matched `ClosetItem`?), and, when owned, *how* it's owned (a direct wardrobe reference vs. a fuzzy AI closet-match). These are independent dimensions, not one flattened state — an anchor can also be owned; a direct reference and a fuzzy match are both "owned" but are different claims and must say so differently. Every tile gets one concise textual caption (`GarmentTile`'s `provenanceCaption`), never color alone, never a single checkmark standing in for several different meanings:
- **"In your closet"** — `isOwned && isDirectReference`: a closet-only generation, where this piece already IS a specific owned item by construction (no fuzzy matching ever ran).
- **"Closet match"** — `isOwned && !isDirectReference`: an AI suggestion that closet-matching separately attached a real owned candidate to. Shortened from the earlier "Best closet match" per the copywriting pass — the grid caption stays concise; the item's own detail sheet (`ClosetItemSheet`, opened on tap) spells out the fuller claim ("The highest-ranked match from your closet.") since that nuance belongs in progressive disclosure, not every tile. The original AI recommendation text (`AnatomyPiece.name`) is always what's shown as the piece's primary description — the matched item's own title/brand/image are additional information, surfaced on tap (see Interaction below), never silently substituted into the recommendation itself.
- **"No closet match"** — `!isOwned`: no suitable match was found. Still shows the real AI-recommended description; the image falls back to a monochrome category illustration (see "Closet-first garment imagery" below), never a fabricated photo.

These captions show on every non-anchor tile unconditionally (not only for the "suggested" case, as an earlier pass had it) — ownership is reported the same way regardless of whether the piece is also the anchor. `isDirectWardrobeReference` (`PiecesGrid`'s prop, set by closet-only generations where every piece is owned by construction) folds into the section-level summary line ("From your wardrobe") instead of a separate row, since each tile already says "In your closet" individually.

**Historical outfits with unreliable matching data**: a piece with no `matchedClosetItem` always reads as "No closet match," whether that's because matching genuinely found nothing or because an older record never carried matching data to begin with — both cases render identically and safely (no fabricated match, no automatic re-matching request fired on open). Distinguishing "confirmed no match" from "never checked" would require a third persisted state closet-matching doesn't store today; treated as a known, honest limitation rather than invented.

**The anchor** ("Style a piece"): rendered first, captioned "Starting piece" (a small `brandAccent`-colored eyebrow, never a colored badge/border/card) — a garment **role**, independent of ownership. An anchor selected from the existing closet resolves to that real `ClosetItem` exactly like any other owned piece (`buildLabeledPieces`'s `anchorClosetItemId` parameter, sourced from `anchorClosetItemIdFrom()` — see "Garment provenance" above): it shows the real wardrobe photo and an "In your closet" caption alongside its "Starting piece" eyebrow — role and ownership are different dimensions and can co-occur, they're never flattened into one state. A camera/library/text anchor has no wardrobe item to resolve and correctly shows "No closet match" instead. Image priority for the anchor specifically: the closet item's own real photo (when closet-sourced) → the user's own uploaded/imported photo (`CreateLookInput.uploadedAnchorImage.publicUrl` or `.anchorImage.uri`, with a `response.input` fallback for a reopened/historical result — see below) → the monochrome category illustration. Never generates a new image to populate this tile.

**Historical/reopened results and the anchor's image**: `anchorImageUrl` is resolved through a fallback chain (`parsedInput?.uploadedAnchorImage?.publicUrl ?? parsedInput?.anchorImage?.uri ?? response.input.uploadedAnchorImage?.publicUrl ?? response.input.anchorImage?.uri`), matching how `anchorItemDescription` already falls back to `response.input` for a reopened result — an earlier version only read from `parsedInput` (route params), so a reopened Results screen could lose the anchor photo even though the backend's own response normalizer (`outfits-response-normalizers.ts`) still reconstructs `anchorImage.uri` from the legacy flat `anchorImageUrl` field. A genuine, acknowledged backend gap remains for a closet-sourced anchor specifically: the API layer deliberately drops the closet item's id at persistence time (`anchorImageId: storageProvider === 'closet-ref' ? undefined : id`, to avoid an FK violation against a non-uploaded reference) — so after any server round-trip, a closet-sourced anchor's *ownership* (not its photo, which survives via the flat URL) can no longer be recovered. Fixing this properly means persisting the closet item's own id in a dedicated field going forward — a real, additive (non-destructive) schema change, deliberately not bundled into this presentation-focused pass; until then, a reopened historical look with a closet-sourced anchor correctly degrades to "No closet match" rather than fabricating one.

**Interaction — one tap target per tile**: an owned piece (a direct reference, a fuzzy closet match, or a closet-sourced anchor — see "The anchor" below) is tappable, opening the existing match-preview sheet (`ClosetItemSheet`, reused outright rather than duplicated), which shows the original recommendation text (`suggestion`) and the matched item's own real title/category/brand/image side by side — the original and its closet match stay visibly distinct, never merged into one string — including its existing rematch thumbs-feedback when the caller provides `onMatchThumbsUp`/`onMatchThumbsDown`. A suggested, unmatched piece is also tappable, opening `SuggestedPieceSheet` — a minimal, honest view of only the name/category/color the recommendation actually carries, explicitly stating it isn't in the wardrobe yet, never inventing a brand or material. An unmatched anchor has nothing to show and stays non-interactive. Transitions use each sheet's own established slide-up presentation (the same family as `CreateSheet`/`ClosetItemSheet` elsewhere) rather than a literal shared-element morph from the grid position — consistent with the Immersive Outfit Viewer's own "reliability over animation complexity" precedent.

A prior pass gave each tile a SEPARATE checkmark badge for "view the match" distinct from the tile's own main press, specifically to let Tier Detail's now-removed individual garment-verification flow repurpose the main tap for its own navigation without losing the ability to rate a match. With that flow gone (see "Removed: individual garment verification" below), the badge was redundant with the tile's own textual provenance caption already saying "Best closet match" — removed per the explicit rule against redundant checkmark overlays once text already communicates the same thing. One press, one meaning, per tile.

**Known, honest limitations of this interaction** (not fabricated around): `findBestClosetMatch` (`lib/closet-match.ts`) returns only the single highest-ranked candidate, not a ranked list — so "other existing closet matches" isn't something the tile/sheet can offer today; showing alternates would require a real change to the matching engine's return shape, out of scope for a presentation pass. Similarly, no route exists today for deep-linking directly into a specific closet item's own full detail screen from outside the Closet tab — `ClosetItemSheet` (the lightweight match-preview) is what's reused here, not the full `ClosetItemSheetView` editor, per the same scoping decision Craft Pass 02 made originally.

### Closet-first garment imagery

The point of "The pieces." is to help the user recreate a recommendation from what they already own — not to generate a picture of every hypothetical suggested garment. **A per-piece image is resolved through a strict, deterministic priority order, never an AI call**:

1. **A direct wardrobe reference or closet-match has a real photo/sketch** (`AnatomyPiece.imageUrl` is non-null) → show it, `contentFit="contain"`, exactly as every other owned-item image in the app.
2. **No real photo exists** (no match, or a match/owned item that itself has no stored image) → show a locally bundled monochrome line-art illustration for that garment's category (`GarmentCategoryIllustration`, keyed by `AnatomyPiece.illustrationKey`).

There is no third tier and no fallback to AI generation at any point — a missing photo always means the monochrome illustration, never a freshly generated picture. `illustrationKey` is computed for *every* piece, always, via `lib/garment-illustration.ts`'s `resolveGarmentIllustrationKey()` — pure, synchronous, offline lookup, reusing the closet-matching engine's own garment-group taxonomy (`lib/closet-match-scoring.ts`'s `extractGarmentGroup`/`getItemGarmentGroup`, backed by `lib/closet-match-taxonomy.ts`) rather than inventing a second, competing category system: a matched `ClosetItem`'s real `category` field is checked first (most reliable — it's the app's own stored taxonomy), then free-text keywords in the piece's own AI-written description, then its coarse slot label (`"Outerwear"`, `"Shoes"`, …), then a generic fallback.

**The illustration library** (`components/outfit-anatomy/GarmentCategoryIllustration.tsx`): 30 line-art illustrations (`GARMENT_ILLUSTRATION_KEYS` in `lib/garment-illustration.ts`) — suit, blazer, vest, shirt, polo, tee, knitwear, cardigan, hoodie, jacket, coat, trousers, denim, shorts, sneakers, loafers, boots, formal shoes, socks, belt, watch, bag, backpack, briefcase, scarf, hat, sunglasses, tie, pocket square, plus a generic `other` fallback (a simple hanger silhouette) for anything unrecognized. Most are real, professionally-designed icons from two MIT-licensed families — **Hugeicons Free** and **Tabler Icons** — path data copied in directly (the same "embed paths, no runtime parsing" pattern `components/ui/app-icon.tsx` already uses for its own Streamline set), hardcoded stroke colors replaced with the caller's `color` prop, stroke widths lightened from each family's own default (vendored Hugeicons paths render at `strokeWidth={1.2}` (source 1.5) and the one Tabler path (`jacket`) at 1.5 (source 2) — a real, on-device-reported issue: at the source weight, these read as "heavy," oversized navigation icons rather than editorial garment placeholders) — otherwise unmodified; see `docs/licenses/THIRD_PARTY_ICON_LICENSES.md` for the full per-icon attribution this MIT usage requires. A handful of categories with no suitable asset in either family (blazer, coat, shorts, loafers, boots, scarf, pocket square) keep Vesture's own original hand-authored line art instead — see that doc's "Why not SVGRepo" note for why a third, mixed-license aggregator wasn't used to close that specific gap (per-icon license verification at the volume needed wasn't something that could be done with confidence). Locally bundled as inline SVG path data either way — no network fetch, no runtime generation, no subscription, zero incremental cost no matter how many times a look is opened, scrolled past, or revisited.

**A category illustration must be recognizable as that garment, not merely present** — a real, on-device-reported failure: the original hand-drawn scarf was a loose blob shape with no wrap, no hanging ends, nothing a user would actually identify as a scarf. Rebuilt with the two things the brief calls for — a wrap looped at the top and two tapered tails of different lengths hanging below it, each with fringe ticks at the tip. When auditing any hand-authored category illustration (the 7 originals above, since the vendored ones are already real, professionally-designed assets), judge it the same way: does the silhouette alone, at thumbnail size, read as that specific garment to someone who hasn't been told what it's supposed to be — not "does a plausible-sounding shape exist for this category."

**Garment-group resolution reuses the matching engine's own taxonomy, not a second one**: `resolveGarmentIllustrationKey()` (`lib/garment-illustration.ts`) calls directly into `lib/closet-match-scoring.ts`'s `extractGarmentGroup`/`getItemGarmentGroup` (backed by `lib/closet-match-taxonomy.ts`'s `GARMENT_GROUPS`/`CATEGORY_TO_GROUP`) — the exact same lookup `closet-match.ts` uses to decide what counts as a match. A `backpack`/`briefcase` distinction (the matching engine's own taxonomy treats both as one `bag` group, since matching doesn't need the distinction) is resolved with one additional, local keyword check on the piece's name/title before falling back to the shared group — a small addition on top of the reused taxonomy, not a competing classification system.

**Zero incremental AI cost, by construction, not by convention**: nothing in the Anatomy-of-a-Look rendering path (`PiecesGrid`, `GarmentTile`, `SuggestedPieceSheet`, `StylistsNote`, `lib/outfit-anatomy.ts`) calls any generation endpoint, makes any network request, or has ever had an effect that does — confirmed by direct audit of every file in `components/outfit-anatomy/`, not assumed. Opening, scrolling, or revisiting an outfit's detail view triggers nothing beyond reading already-persisted data. This was true of the original Craft Pass 02 build too (the "suggested piece" placeholder was always a static icon, never a generation call) — this pass's illustration library replaces that static icon with a more informative one, not a behavior change.

### The stylist's note.

A personal note, not a chat bubble or an AI-sparkle card — plain Switzer typography, no border, no icon. `whyItWorks` is always the lead; `stylingDirection`/`fitNotes` sit behind a "Read more" / "Show less" toggle (`StylistsNote`), never shown unsolicited. (The label was "Explore the styling" until the copywriting pass; see [Editorial Copywriting](#editorial-copywriting).) Attributed to a named stylist persona (`stylistName`) only when the recommendation genuinely came from one (Ask a stylist) — never fabricated for the default structured-form flow. Renders nothing at all when the recommendation carries none of these fields, rather than an empty section.

### Where it's wired

`ImmersiveViewerDetailSheet` (the Immersive Outfit Viewer's own detail sheet — `ImmersiveViewerDetail.pieces` carries the full `LabeledPiece[]`, not a flattened summary), `LookResultCardView` (the canonical Outfit Details presentation — Results, Style a piece, Build from closet, Ask a stylist, **and Tier Detail**, all route through this one component — see "Canonical Outfit Details" below), `trip-day-card.tsx`'s non-closet-constrained days (Travel Planner). Every one of these already reaches the Immersive Viewer too (via each screen's own `onViewImage` wiring from Craft Pass 01), so opening the full-screen illustration and swiping up for details shows the identical Anatomy-of-a-Look presentation as the inline card — one outfit-detail system, not two.

**Deliberately not wired**: Week's day row and Home's hero show only a thumbnail + title (no inline piece breakdown) — tapping either already opens the Immersive Viewer, which carries the full treatment. Trip days generated from a known closet-item-id set keep `OutfitItemThumbnailRow` (image thumbnails with multi-select, used by the Swap-outfit/Generate-Variants flow) rather than being converted to `PiecesGrid`'s own simpler selection model — replacing it would have silently dropped real, working functionality. "Does It Work in My Closet?" (`ClosetFitCheckScreen`) evaluates a single garment, not an outfit breakdown — out of scope for this pass.

### Canonical Outfit Details

**One cohesive Outfit Details experience, not one per creation workflow.** An earlier pass converted Results/Style-a-piece/Build-from-closet/Ask-a-stylist onto `LookResultCardView`, but left Tier Detail (reached from Week's calendar) rendering its own separate, older presentation (`LookTierDetailCard`'s own rounded card for the illustration/title, its own standalone pill-shaped Second Opinion button, its own Love/Hate row, and a "Check recommended pieces" section using the row-list predecessor of `PiecesGrid`) — a real gap, caught by the user testing the live app rather than by this pass's own earlier review. `TierDetailScreen.tsx` now renders `LookResultCardView` directly, the same component every other outfit surface uses, instead of a parallel visual system. `LookTierDetailCard` and `LookRequestReviewCard` (the two bespoke, now-fully-unreferenced components this left behind) were both removed outright in a later pass, once confirming they'd genuinely gone to zero callers.

**A generated-results screen leads with the result, not a summary of what the user just submitted.** Both Results screens (`app/results/[requestId].tsx`, single multi-tier request; `app/results/MultiLookResults.tsx`, multiple alternative slots of one tier) used to open with a `ScreenHeader title="Outfit Results"`, a "Your Looks"/"[Stylist]'s Looks" heading plus a "N distinct styling directions..." sentence, and an oversized rounded `LookRequestReviewCard` repeating the starting piece, item count, vibe keywords, and target tier the user had just chosen on the previous screen — all before a single generated outfit appeared. Removed entirely: every one of those fields is already represented *in* the result itself (the starting piece in "The pieces." grid, the tier beneath the outfit's own editorial title) or simply isn't needed once the user has already seen what they're reviewing. Each screen now opens with a minimal back-only `ScreenHeader` (no title — matching Tier Detail's own precedent) directly followed by the `LookResultCard`(s). When a screen genuinely has more than one alternative to distinguish (`MultiLookResults`' multiple same-tier slots), a single small "Look N of M" label stays — omitted entirely when there's only one. This is a permanent rule for any future generated-results surface: lead with the outfit, not an echo of the request.

The only thing contextual is which **actions** a caller wires up: Tier Detail (an already-planned outfit) passes no `onSave`/`onAddToWeek` — `LookResultCardView` simply omits that row rather than rendering a permanently-disabled button, per "use contextual configuration to determine available information and actions, don't maintain separate visual systems." Tier Detail's own tier-level "best for" context (distinct from the specific recommendation) renders as one small muted caption line above the card — supplementary screen context, not a competing outfit-details system.

**Open composition, not an enclosing card**: `LookResultCardView` itself no longer wraps its content in a bordered/rounded outer `View` — the illustration, title, pieces, and stylist's note sit in open space, separated by whitespace and the pieces grid's own structure rather than a card boundary. Buttons use `radius.sm` (6pt, the app's standard control radius — see the Radius table), never a 999pt pill, with the sole exception of a few explicitly-exempted native/circular affordances (the central Create action, circular avatars, `OutfitActionsAccordion`'s small circular chevron toggle).

**Header**: a short, deterministic editorial title (`buildEditorialOutfitTitle`, `lib/outfit-utils.ts` — e.g. "Stone bomber, styled." derived from the anchor item, never a second AI call) with one metadata line beneath it (tier label plus any caller-supplied context tags, e.g. Tier Detail's "best for" occasions — `metadataTags` prop). This replaced an eyebrow-tagged *full* AI title (which could run to a full sentence of its own) sitting directly above an ALSO-tier-labeled nav header — a real, on-device-reported redundancy ("Casual" appearing in the nav header, the eyebrow, and the outfit card all at once). `ScreenHeader`'s `title` prop is now optional specifically so a screen whose body already states its own title/context (this one) can render a minimal back-only header instead of repeating it a third time — see Tier Detail's own call site.

**Compact action bar, borderless**: Love, Not for me ("Hate it" was renamed per the copywriting pass — same negative-feedback semantics, a more constructive label), and Second opinion share one row with thin hairline dividers between them rather than each sitting in its own bordered button — a selected preference fills solid (`theme.colors.text`) as its visible-selection state, never relying on color alone and never Swiss Vermilion (reserved for the signature uses in "Signature accent color" below, not a general selection/success color). "Review my outfit" is a single full-width button directly below a fine top rule — no heading or supporting sentence above it (the action is self-explanatory); the full outfit selfie review it opens is independent of any per-garment check, since that workflow no longer exists (see below).

### Removed: individual garment verification

The "Check recommended pieces" workflow (photograph an individual garment, ask AI whether it matches the recommendation) has been removed from Vesture entirely — an explicit feature-simplification decision, not an oversight. Removed: `app/check-piece.tsx`/`CheckPieceScreen.tsx`/`CheckPieceClosetItemPreview.tsx`/`useCheckPieceImage.ts`/`useCheckPieceAnalysis.ts`/`useCheckPieceSave.ts`, its route registration, `useTierDetailActions.ts`'s `handleCheckPiece`, the frontend `services/compatibility/` module (confirmed its only caller before deletion), and the three `trackCheckPiece*` analytics functions/events. The backend's `compatibility` module/routes/repository were deliberately **left in place** — its repository is referenced by other backend modules (`closet-outfit-sync`, `style-guides`, `closet-matching-vocabulary`), so removing it would be a larger, riskier change than this pass's actual goal (removing the frontend-triggered workflow); an unused route sitting there costs nothing recurring.

This also simplified `GarmentTile`/`PiecesGrid` back to one tap target per tile — the separate checkmark badge and camera-icon overlay both existed only to serve this now-gone workflow (see "Interaction" above). Do not reintroduce a per-garment "check this against a selfie" capability without a real product decision to bring the feature back — the shared camera/photo-library/AI-analysis/closet-matching infrastructure it used (headshot upload, wardrobe item photography, product imports, purchase evaluation, the full outfit selfie review) remains fully intact and is not what was removed.

### Navigation — floating back vs. a permanent header

A floating, scroll-triggered "Back" pill (`AppScreen`'s `floatingBack` prop) was found combined with an already-present, permanent, safe-area-correct back chevron (`ScreenHeader`'s `showBack`) on **seven different screens** (`GenerateOutfitsScreen`, `stylist-outfit`, `TripDayVariantsScreen`, `create-look`, both Results screens, and Tier Detail) — a genuinely shared, copy-pasted mistake, not one screen's isolated bug. `floatingBack` only appears past ~80px of scroll and is absolutely positioned, so it sits on top of whatever the user has scrolled to by then — on a screen that already has a permanent header rendering the same control, it's pure redundant overlap, never useful. Fixed at the root: `floatingBack` removed from all seven call sites, `ScreenHeader showBack` is the sole back control on every one of them. The two mechanisms are mutually exclusive — `floatingBack` exists only for a screen with genuine full-bleed hero imagery at the very top and NO other header; never combine it with `ScreenHeader showBack` (or `backButton`) on the same screen.

**Genuine data-model limitation** (reported, not silently worked around): `ClosetItem` has no availability/care-status field at all — no "at the dry cleaner," "archived," or "temporarily unavailable" concept exists anywhere in the schema today. Section 8's availability indicators are not implemented; inventing a visual treatment with no backing data would be exactly the fabrication this whole feature is built to avoid. Adding such a field is a real, separate, larger change (schema + sync + wardrobe-management UI) outside this pass's "no destructive migrations / no significant architectural changes" boundary.

## Accessibility

- Dynamic Type: text scales from the `AppText` role table, not fixed pixel sizes — verify at larger accessibility sizes that layouts reflow rather than clip. Switzer's metrics scale the same way system-font Dynamic Type does; nothing in the font choice itself opts out of scaling.
- VoiceOver: every icon-only control carries an `accessibilityLabel`; images that convey information (not pure decoration) get a meaningful label (e.g. "Today's outfit: navy suit"), decorative/full-bleed photography that's redundant with adjacent text is marked `accessible={false}`.
- Contrast: `mutedText`/`subtleText` on `background`/`surface` must clear WCAG AA for their size; never drop below `subtleText`'s contrast for anything carrying real information (as opposed to a true decorative mark). `brandAccent` (Swiss Vermilion) clears 4.5:1 against both `background` values in light and dark — see [Signature accent color](#signature-accent-color).
- Glyph coverage: Switzer's bundled weights cover standard Latin + accented characters, punctuation, currency symbols, and the `°` temperature glyph used throughout weather/measurement text — all verified render correctly. A genuinely unsupported character (e.g. an unusual script) falls back to the OS's own font substitution automatically; don't special-case this unless a real gap is found in testing.
- Touch targets and reduce-motion: see [Interaction and motion](#interaction-and-motion).
- Safe area: always via `AppScreen`'s existing `SafeAreaView edges` handling — no manual status-bar-height math.

## Color

| Token | Light | Dark | Use |
|---|---|---|---|
| `background` | `#FFFFFF` | `#000000` | Screen background |
| `surface` | `#FFFFFF` | `#121212` | Card/sheet fill (relies on `border`, not a fill-color shift, to read as distinct from `background`) |
| `subtleSurface` | `#F7F7F7` | `#1C1C1E` | Secondary fill — inputs, inactive pills, thumbnail placeholders |
| `card` | `#FFFFFF` | `#121212` | Same as `surface` today — kept separate in case a future screen needs them to diverge |
| `border` | `#E5E5EA` | `#2C2C2E` | Hairline dividers, card outlines — the PRIMARY way regions are separated, not fill color |
| `text` | `#1C1C1E` | `#F5F5F7` | Primary text/icons |
| `mutedText` | `#6E6E73` | `#98989D` | Secondary text |
| `subtleText` | `#8E8E93` | `#636366` | Tertiary text, placeholders |
| `accent` | `= text` | `= text` | **Intentionally equals `text`.** Chrome (buttons, active tab, links) stays a neutral ink color, not a color statement. |
| `inverseText` | `#FFFFFF` | `#000000` | Text on an `accent`/`text`-filled surface |
| `danger` | `#FF3B30` | `#FF453A` | Destructive actions and errors only — the one semantic-status color exception |
| `dangerSurface` | `#FFF1F0` | `#3A1210` | Error banner/toast background |
| `overlay` | `rgba(0,0,0,0.5)` | `rgba(0,0,0,0.7)` | Modal backdrop |
| `brandAccent` | `#C83B32` | `#D9534A` | Swiss Vermilion — Vesture's signature brand color. See below; never a background/surface/button fill. |
| `onImageText` | `#FFFFFF` | `#FFFFFF` | Fixed white type/controls on a darkened photograph (Home hero). Same value in both appearances — the hero scrim makes the backdrop dark either way; the theme-relative `inverseText` inverts the wrong way here. |
| `onImageMutedText` | `rgba(255,255,255,0.72)` | `rgba(255,255,255,0.72)` | Fixed muted-white supporting copy over a darkened photograph. |
| `onImageInk` | `#1C1C1E` | `#1C1C1E` | Fixed ink for labels sitting on a white on-image fill (e.g. "Wear this"). |
| `onImageBorder` | `rgba(255,255,255,0.5)` | `rgba(255,255,255,0.5)` | Fixed hairline border for on-image controls (secondary hero button). |
| `imageScrim` | `rgba(0,0,0,0.42)` | `rgba(0,0,0,0.42)` | Functional legibility scrim over full-bleed hero imagery. Not `overlay` (modal backdrops). |
| `onImageCanvas` | `#1C1C1E` | `#1C1C1E` | Fixed dark backdrop behind full-bleed hero imagery while it loads. |

**Never hardcode a color, font, or radius value in a component — always reference a token.**

**One definition per value (Phase 02A).** The light palette is written once, in `constants/theme.ts`'s static `theme.colors`. `constants/themes.ts`'s `lightTheme.colors` is derived from it (a spread copy), and the dark palette lives only in `darkTheme`. A new colour token goes into both `theme.colors` and `darkTheme.colors`, with an `AppTheme` type entry. `constants/__tests__/theme-tokens.test.ts` fails if the light copies diverge or the light and dark key sets differ, and it also pins the radius and spacing scales to the tables in this file.

### Signature accent color — Swiss Vermilion

Vesture is approximately **98% monochromatic, 2% accent color** (excluding garment photography and outfit illustrations, which keep their real colors always). Swiss Vermilion (`brandAccent`) is the one deliberate exception to the monochromatic chrome rule — inspired by classic Swiss modernist graphic design, where a single disciplined use of color creates identity and tension against an otherwise neutral composition. Think the one red mark on an otherwise black-and-white Swiss transit poster, or the red second-hand on a Swiss railway clock: **a punctuation mark, not a theme.**

**Primary application — the wordmark's period.** `vesture.`'s final period renders in `brandAccent`; the rest of the word stays `text`. This is the signature application and should remain the most prominent one — see [Wordmark](#wordmark).

**Approved secondary applications** — evaluated individually, not applied as a rule:
- Today's date in the Week planner's date column (`components/cards/week-row-primitives.tsx`'s `WeekDateColumn`) — the one shipped secondary application so far.
- A thin underline beneath an active category filter.
- A small active-state navigation indicator.
- A small selection marker.
- An occasional editorial accent drawing attention to one genuinely important thing.

A secondary application is justified only when it visibly improves the composition or clarifies information hierarchy after an actual on-device look — **never add one reflexively just because a spot "could" take color.** When in doubt, leave the element monochromatic. Color is never the *sole* channel communicating selection, status, or functionality (e.g. the Week date above is still legible/positioned correctly without the color; it's a supplementary emphasis, not the only signal).

**Prohibited applications** — these stay monochromatic without exception:
- Primary/secondary button fills, the central Create button.
- Backgrounds and surfaces of any kind (no tinted surfaces).
- Headings and body typography (color conveys brand, not reading hierarchy).
- Standard icons, navigation labels, borders/separators, cards/containers, form controls.
- Decorative gradients, large colored icons, glows, or any treatment beyond a precise, small, flat application.
- Garment colors or Vesture Editorial Realism illustration colors — real content colors are never altered to make room for the brand color.

**Never confused with `danger`.** Both happen to sit in the red family, but they mean opposite things — `danger` is a semantic status color (errors, destructive actions) and must stay reachable for that meaning alone; `brandAccent` is a brand identity color with no status meaning. Never reuse one token for the other's job, even where the colors look superficially similar.

**Contrast**: `#C83B32` (light) against `background`/`surface` white is 5.1:1; the dark-mode value `#D9534A` against `background` black is 5.3:1 and against `surface`/`card` (`#121212`/`#1C1C1E`) is 4.7:1/4.3:1 — all comfortably clear WCAG's 3:1 non-text/UI-component minimum, and the two headline pairings (full background) clear the stricter 4.5:1 text minimum too. The dark-mode value is intentionally lightened over the light-mode value (not reused as-is) specifically to hold that margin against a near-black background.

### Radius

| Token | Value | Use |
|---|---|---|
| `none` | 0 | Full-bleed/edge-to-edge imagery — never rounded |
| `sm` | 6 | **Ordinary controls**: buttons, text inputs, segmented controls, action-pill rows |
| `md` | 8 | Garment thumbnails, large editorial imagery (0–8pt range) |
| `lg` | 16 | Native modal sheets (top corners only), the rare genuinely-prominent panel |
| `pill` | 999 | **Reserved** — genuine pill/circular shapes only: filter/selection chips (including a chip-styled inline entry like the travel `ChipGrid`'s "Add something else"), the central Create button, circular avatars, small circular icon controls (`OutfitActionsAccordion`'s chevron toggle, `FullscreenNavArrows`), and scroll-triggered floating pills — the floating back pill (`AppScreen`'s `floatingBack`/`FloatingBackButton`). The Closet gallery's old scroll-triggered floating "Add" pill was retired in WP3 (its Add action moved into the header toolbar); it is no longer a sanctioned pill exception. A floating pill keeps the `FloatingBackButton` shadow (`'#000'`, 0.1, radius 8, elevation 4): the shadow is what separates a floating control from the content scrolling beneath it, not decorative elevation. Not for ordinary buttons, inputs, segmented controls, or full-width list rows. This is the complete list; every other "pill exception" sentence in this file refers back to it. |

There is no `xl`. Per [Surfaces](#surfaces--cards-are-not-the-default), the question for any container bigger than `lg` is whether it should be a container at all, not what radius to give it.

**Writing a radius (Phase 02A):** always a token (`radius.sm`, `radius.pill`, …), never the number, even when the number is on the scale. A literal `999` hides whether the shape is a sanctioned pill, and `radius.pill` says it. A circle computed from its own size (`diameter / 2`, as in `VestureOrbit`) is geometry, not a token use, and stays computed. `VestureLinear`'s 1pt rounding is a documented exception (see that section). Off-scale literals (18/20/22/24/28/…) are migrated surface by surface in Phase 02B+, not by a mechanical sweep, because each one is a visible change. The remaining counts are the Phase 02D ratchet baseline in `docs/phase-02a-audit.md` §8.

### Icons

`components/ui/app-icon.tsx` — hand-drawn Streamline-style (14×14 viewBox, stroke-based); kept over SF Symbols (no official bridge, `expo-symbols` still beta). 14–16px inline, 18–22px standard UI, 24px+ emphasis. Structural only — never decorative; sparkle/wand glyphs reserved for genuine AI-action affordances.

## Wordmark

`vesture.` — lowercase, **Switzer Medium** (tried against Regular and Semibold; Medium reads as confident without tipping into heavy — see `fontFamilies.medium`), natural kerning with a light `size * 0.02` letter-spacing, the trailing period baseline-aligned with the lowercase letters at the same size (never enlarged, never separated out as a decorative dot). The period renders in **Swiss Vermilion** (`brandAccent`) — the wordmark's primary accent application, and the one place this color appears every time the brand mark does. Implemented as a typographic component (`components/ui/wordmark.tsx`'s `Wordmark`), not an image asset — crisp at any size, and themes correctly between light/dark (the lettering via the standard `text` token, the period via `brandAccent`, both resolved through `useTheme()` so both halves theme correctly without a baked-in color). Used at brand moments only, never as a body or heading face elsewhere. Today that is exactly two `Wordmark` call sites, the Home header and the auth welcome screen (`app/auth/index.tsx`). The app-initialization splash (also shown while onboarding hydrates) renders the same lettering through `VestureSignature` (static letters, pulsing period), and the splash-to-Home shrink overlay in `app/(app)/_layout.tsx` draws it inline. Both are known duplicates of `Wordmark`'s markup, kept so far because each has to animate a part of the mark independently. Settings/About does not show the wordmark (an earlier version of this line said it did).

The one place this component can't reach is the native OS-level launch screen (`app.config.ts`'s `expo-splash-screen` plugin), which requires a static image file before any JS runs — `assets/images/splash-wordmark.png`, regenerated to match (Switzer Medium, vermilion period, same `imageWidth`/proportions so the handoff to the live component shows no visible pop). Regenerate this asset with the same font/color whenever the wordmark's visual spec changes again; it does not update itself.

**Home header sizing** (`app/(app)/home-header-logo-constants.ts`'s `HOME_HEADER_WORDMARK_CONSTANTS`): a single source of truth for the wordmark's `fontSize` (24pt — ~26% larger than an earlier, on-device-reported-as-too-small 19pt, within a deliberate 25-35% prominence increase) and the header row's `rowHeight` (48pt, tightened from a 56pt row that read as excessive vertical whitespace once the larger wordmark filled it better on its own). Both the Home header itself and the root layout's splash-to-Home shrink transition (`app/(app)/_layout.tsx`) read these same constants rather than each hardcoding its own numbers — changing either value here keeps the shrink animation's landing point correct automatically, by construction, not by a second coordinated edit. The wordmark stays centered within the header row regardless of the adjacent profile avatar (the avatar is `position: 'absolute'`, outside the row's own centering flow) — never compensate for the avatar by nudging the wordmark's own alignment.

**Home header profile avatar**: a circular, ~34pt touch target (`AVATAR_SIZE` in `HomeScreen.tsx`) showing the user's own saved identity-reference photo (`profile.headshotImageUrl`) when one exists — `contentFit="cover"` + `contentPosition="top"`, the same face-biased crop convention already established for `ProfileSummaryCard`'s own larger headshot preview (reused, not reinvented). Falls back to the generic outline person icon only when no headshot is saved — never a broken image, never a fabricated placeholder photo. The original profile photo asset itself is never modified or re-cropped by this — only the avatar's own *display* is cropped, exactly like every other `contentFit`/`contentPosition` display convention elsewhere in the app.

## Outfit sketch illustration style — "Vesture Editorial Realism"

Governs every AI-generated outfit illustration (tier results, trip days, closet-generated outfits, paired closet-item sets). Lives in `domain/ai-prompts/sketch-style-preamble.ts` (outfit/figure sketches) and `domain/ai-prompts/closet-item-sketch.prompts.ts` (single/paired product sketches) — both share the same visual system.

> A sophisticated, hand-rendered fine-art illustration — not a cartoon, not a flat vector, not a literal photograph. Confident linework beneath a restrained, subtly painterly finish; fabric rendered with real weight and drape, construction detail (lapels, stitching, buttons, texture) faithful to the actual garment. The figure stands in a natural, relaxed, confident pose, shown head to footwear, against a seamless near-white to very light neutral-grey studio backdrop — no paper grain, no decorative wash, no environment. Only a soft, natural grounding shadow beneath the feet. Consistent subject scale and framing, composed for an immersive edge-to-edge mobile display. No text, borders, logos, or watermarks.

Two rendering tiers, by subject-identity source:
1. **No headshot on file**: a generic figure, head included, matched to the profile's existing `hairColor`/`skinTone` fields via `domain/closet/body-type-severity.ts`'s `buildSubjectRenderingBrief` — plain text-to-image generation (`generateImage`, no reference image). Never claims a likeness it can't actually provide.
2. **Headshot on file**: the figure's face, hair, proportions, and complexion should resemble the user's actual saved photo — see "Canonical identity-reference pipeline" below for how this is actually built and why it does NOT use `/v1/images/edits` + `input_fidelity` (an earlier documented plan for this; the `input_fidelity` parameter caused a real generation failure against the configured model and was abandoned — don't reintroduce it).

**Canonical visualization request contract (Phase 03):** every active generation workflow that produces an outfit illustration must satisfy the contract in `domain/ai-prompts/visualization-contract.ts` — explicit identity / garment / composition / rendering inputs, with `validateVisualizationRequest` (request shape) and `validateSketchPromptText` (prompt text) as the pure checks, pinned by `domain/ai-prompts/__tests__/visualization-contract.test.ts` across all three outfit-sketch builders. Three separated responsibilities: the photograph determines WHO appears (an identity reference, not a style reference), the wardrobe determines WHAT that person is wearing (the authoritative outfit composition), Vesture Editorial Realism determines the presentation. The full generation-path map — which paths exist, which are reachable, what each attaches and persists — is `docs/generation-paths.md`. Request correctness is not visual fidelity: likeness acceptance is three-level (reference attached / identity conditioning effective / recognizable likeness), and only the last is judged by the user on his iPhone.

### Canonical identity-reference pipeline

**The actual root cause, found by tracing the real data flow, not assumed**: a saved profile headshot was never reaching outfit-sketch generation at all, for two independent, now-fixed reasons. First, `api-profile-service.ts` (the profile service's backend-sync implementation) had a hand-written, field-by-field request/response mapping that simply never included `headshotImageUrl` in either direction — the photo was uploaded to storage and held in the local `Profile` object, but silently dropped before ever reaching the server. Second, the backend's `UserProfile` table had no `headshotImageUrl` column at all to receive it even if it had been sent (`backend/prisma/migrations/20261206000000_add_headshot_to_profile` — additive, nullable, no backfill). Both are fixed; a generic "preserve facial identity" prompt sentence was deliberately NOT added as a band-aid while the real photo still wasn't being supplied — see Part III/4 of the request that drove this.

**Two parallel generation pipelines, both fixed identically**: this app's "local-first migration" means outfit generation runs two implementations of the same logic — an on-device one (`lib/outfits-ai/`, `lib/closet-ai/`, primary in production) and a backend one (`backend/src/modules/outfits/`, `backend/src/modules/closet/`, used when the on-device path is unavailable). Both call the exact same shared prompt builders (`domain/ai-prompts/`), so a prompt-text-only fix (like the smart-casual formality rule below) benefits both automatically — but a fix that needs real image bytes (the identity reference itself) has to be wired into BOTH platforms' own `generateImage` call sites, since each resolves "what's the headshot" differently (backend: `UserProfile.headshotImageUrl`, a public HTTPS URL; on-device: the local SQLite profile row's `headshotImagePath`, resolved to a `data:` URI via `localImageToDataUrl`/`imageUriFor`, the same pattern already used for the anchor's own local image). Both are wired — `backend/src/modules/outfits/tier-sketch.service.ts` + `backend/src/modules/closet/closet-outfits.service.ts` on one side, `lib/outfits-ai/outfits-generation-service.ts` + `lib/outfits-ai/tier-sketch-service.ts` + `lib/closet-ai/closet-outfit-sketch-service.ts` on the other.

**Mechanism — reused infrastructure, not a new one**: both `openai-client.ts` implementations (`backend/src/ai/openai-client.ts` and the on-device `lib/ai/openai-client.ts`) already supported a `styleRefImageUrls` reference-image path — built for, and already shipping in, closet single/paired-item sketch generation (an item's own photo as its sketch's reference). Passing the user's headshot through that exact same mechanism for outfit-tier sketches is extending proven infrastructure to a second call site, not adopting a new one. When `styleRefImageUrls` is populated, the call moves onto the richer Responses-API `image_generation` tool path instead of plain `/v1/images/generations` — a real, different (more expensive) billing shape, see "AI cost discipline" below.

**Prompt role separation** (`buildTierSketchPrompt`'s `hasIdentityReference`, `buildClosetOutfitSketchPrompt`'s identical flag): when a reference image is attached, an explicit IDENTITY REFERENCE instruction states the photo governs the person's appearance ONLY (face, hair colour/style/hairline, approximate age, complexion, distinctive features, natural physique/proportions) — it has no bearing on which garments are drawn, which still comes exclusively from the Outfit list elsewhere in the same prompt. The Vesture Editorial Realism illustrated style still applies — this is a hand-rendered illustration of the real person, never a literal photograph or a photo-editing pass.

**Honest fallback, always**: a user with no saved headshot sees the exact same generic-figure behavior as before this pass — no cost change, no broken image, no claim of a likeness the pipeline can't provide. "Build from closet," "Style a piece," "Ask a stylist," tier regeneration, and trip-day sketches all route through this same identity-reference resolution — trip-day sketches were a real, confirmed gap (traced, not assumed: `lib/trips-ai/trip-day-sketch-service.ts` and its backend mirror `trips.service.ts`'s `generateDaySketch` never resolved a headshot or passed `styleRefImageUrls` at all, on either platform) now closed as part of the pass that found it, matching every other personalized complete-outfit workflow. Historical illustrations are never retroactively regenerated by any of this — identity-reference conditioning only applies to a future generation or an explicit regeneration request.

**A second, real root cause behind a recurring "still shows a generic model" report, found by tracing the request, not re-guessing at the prompt**: `domain/closet/body-type-severity.ts`'s `buildSubjectRenderingBrief` generates a generic HEAD / FACE description line ("…this is not a specific person's likeness, just a figure consistent with this profile's coloring") whenever the profile has a hair color or skin tone on file — correct when there's no headshot, but it was being emitted **unconditionally**, even on calls where a real headshot WAS attached and the identity-reference instruction was separately telling the model to match that exact person. Two contradictory instructions in the same prompt, not a missing-reference-image problem — the photo genuinely reached the request; the text sitting next to it worked against it. Fixed by adding a `hasIdentityReference` flag to `SubjectRenderingInput` that suppresses the SKIN TONE and HEAD / FACE lines (and the skin-tone negative-prompt terms) whenever true, threaded through every call site on both platforms (tier, closet-outfit, trip-day) — physique/height/proportion guidance is unaffected, since those come from real measurements regardless of whether a photo is attached. Covered by `domain/closet/__tests__/body-type-severity.test.ts`.

**A third, separate root cause, specific to the on-device Build-from-closet path**: its headshot resolution (`lib/closet-ai/closet-outfit-sketch-service.ts`) is cached once per app session for performance (every outfit in one `generateOutfits` batch must see the same body) — but the cache had a documented `resetSubjectBriefCache()` escape hatch that was never actually called anywhere, so saving or changing a profile photo mid-session had no effect until the app was fully restarted; a session that resolved "no headshot" even once (e.g. before a headshot existed) would silently keep generating un-personalized outfits for its entire remaining lifetime, with no visible difference from a correctly-personalized result. Now wired into `contexts/app-session-provider.tsx`'s `saveProfile` success path. The on-device tier and trip-day paths were never susceptible to this — neither caches its profile/headshot resolution across calls.

**Shared instruction text, not a third copy**: the IDENTITY REFERENCE prompt instruction itself was independently duplicated (with a one-word difference) in `closet-outfit-sketch.prompts.ts` and `tier-sketch.prompts.ts` before this pass; both, plus the newly-wired `trips.prompts.ts`, now call one canonical `buildIdentityReferenceInstruction(hasIdentityReference)` in `sketch-style-preamble.ts` instead.

### Strict anchor garment fidelity

**The anchor is fixed; only the complementary pieces are flexible** — a real, on-device-reported failure: a single-breasted herringbone sport jacket selected as the Style-a-piece anchor was rendered double-breasted. Root cause, found by tracing the actual prompt construction: `resolveAnchorDescriptionForSketch` (backend and on-device versions alike) already calls OpenAI vision on the anchor's own photo and computes `antiDrift` — comma-separated terms naming the SPECIFIC wrong garment a sketch model tends to substitute (e.g. "double-breasted blazer, peak lapels, six-button front" for a single-breasted jacket), paid for on every anchor-image generation — but this value was discarded before ever reaching `buildTierSketchPrompt`. Fixed: `buildTierSketchPrompt`'s new `anchorAntiDrift` parameter renders an ANCHOR CONSTRUCTION LOCK block (mirroring the existing color-lock block's own pattern and severity) naming exactly what must NOT be drawn, and both generation pipelines now thread the already-computed value through instead of dropping it. Zero added cost — this is data the vision call already produced.

The vision description schema itself (`ANCHOR_SKETCH_DESCRIPTION_JSON_SCHEMA` in `domain/ai-prompts/anchor-description.prompts.ts`) now explicitly requires stating single-breasted vs. double-breasted, lapel style, and button count for any tailored jacket/blazer/coat — previously implied only by a generic "closure mechanism" field, now named directly since it's the single most commonly misrendered construction detail.

**"Build from closet"** already had strong garment-fidelity safeguards before this pass — `closet-outfit-sketch.prompts.ts`'s `constructionRule` reads each garment name literally (collar/button/neckline construction inferred from the stored item name, e.g. "polo" → soft collar + short placket, never a full button-front), backed by real structured metadata (`colorFamily`/`material`/`pattern`/`silhouette` sampled from the actual item, not loosely inferred) and its own `EXACT ITEM LIST`/`FINAL VERIFICATION CHECKLIST` hard constraints. No changes were needed there for this pass.

**Known, deliberately out of scope this pass**: passing the anchor's own photo as a second simultaneous reference image (alongside the identity reference) was considered and not attempted — it adds real dual-image role-separation complexity and further cost on top of the identity-reference work above; the text-based anchor construction lock is the chosen fix for now. If the construction lock alone proves insufficient against real on-device testing, that's the next lever to pull, not a reason to add more prompt text indefinitely.

### Formality calibration

**Judge the complete outfit holistically — a sport jacket alone is not businesswear; a sport jacket plus a dress shirt, necktie, dark formal trousers, and polished dress shoes collectively is.** Vesture's actual tier taxonomy is three tiers — `business`, `smart-casual`, `casual` (`OutfitTierSlug`) — and calibration works within those three, never a competing classification system. A real, on-device-reported failure: an outfit the stylist itself labelled "Smart Casual" was styled with a full dress-shirt-and-necktie combination, reading as business attire. Root cause: the business tier already had explicit shirt/footwear guidance in the freeform generation path (`outfits.prompts.ts`); smart-casual had none there at all, so nothing stopped the model defaulting toward business dress whenever a sport jacket or blazer was present. `buildSmartCasualFormalityRule()` (`base-stylist-rules.ts`, shared and injected into both `buildGenerateOutfitsInstructions` and `buildRegenerateTierInstructions`) now states this explicitly: open-collar shirts, knit polos, fine-gauge crewnecks/turtlenecks, tailored chinos or textured trousers, loafers/Chelsea boots/a refined sneaker — never a necktie unless the user explicitly asks for one or a specific context justifies it. `closet-outfits.prompts.ts`'s own pre-existing smart-casual `FORMALITY_GUIDE` entry (Build from closet) gained the same necktie exclusion and holistic-judgment framing.

**The anchor's formality never moves to resolve a conflict with the requested tier — only the complementary pieces do.** `buildAnchorFormalityConflictRule()` (same shared location) states this directly: a formal anchor dressed toward a more casual tier gets knitwear instead of a dress shirt, relaxed trousers instead of formal ones, casual footwear instead of dress shoes — never a reinterpreted anchor. This is the styling-recommendation-stage counterpart to the anchor construction lock above (which protects the SAME invariant at the illustration stage) — the stylist and the visualization engine each independently guard against altering the anchor, at their own respective stage, rather than relying on just one of them to catch it.

**Recommendation vs. visualization stay distinct responsibilities, by construction**: the stylist (`outfits.prompts.ts`/`closet-outfits.prompts.ts`) decides what to recommend; the sketch prompt (`tier-sketch.prompts.ts`/`closet-outfit-sketch.prompts.ts`) only ever renders the already-decided `keyPieces`/`shoes`/`accessories` list it's handed, via its own `EXACT ITEM LIST`/verification-checklist hard constraints — it never has latitude to add, remove, or substitute a piece to make the look feel more "complete" or "editorial". The two prompt-construction stages were already architecturally separate before this pass; the formality and anchor-fidelity fixes above work BECAUSE of that separation, correcting the recommendation stage (what the stylist proposes) and the visualization stage (how the anchor specifically is drawn) independently rather than conflating them.

### AI cost discipline — what changed, honestly

Every fix in "Canonical identity-reference pipeline" and "Strict anchor garment fidelity" above was evaluated against this standing rule; none of them silently increases cost for a user this doesn't apply to:
- The anchor construction lock (antiDrift wiring) and the formality/anchor-conflict prompt rules are **pure text changes to prompts that already run** — zero added API calls, zero added cost, for every user.
- The identity-reference image path is the one real, honest cost increase: **only when a user has saved a headshot**, every tier-sketch/closet-outfit-sketch generation for that user moves onto the Responses-API reference-image billing path (more expensive than plain text-to-image, same mechanism and cost shape already accepted for closet-item sketches). A user with no saved headshot sees zero change. This tradeoff was made deliberately, not silently — it directly serves the request's own stated top priority ("I want to see myself... My face"), reuses already-adopted infrastructure rather than a new/pricier model, and is documented here and in `docs/design-migration-tracker.md` rather than hidden in a commit diff.
- No AI-generated category thumbnails, no runtime AI avatar cropping, no automatic regeneration loops, and no additional AI calls merely to verify a generated illustration were introduced anywhere in this pass.

**Known open issue**: head-to-body proportion on tall/muscular profiles has had three rounds of prompt-level fixes (height ratio, shoulder-width anchor, proximity-boosted negative instructions) and still shows a visibly undersized head in real testing. Next lever to try is the model itself (`gpt-image-2.6-flare` vs. the current default `gpt-image-2.6-sunburst` for `outfitSketchModel`) rather than further prompt tuning — see `lib/ai/model-config.ts`.

## Week — a disciplined editorial calendar

A real on-device report showed the Week screen's rows stacking vertically — date, weekday, title, weather, thumbnail, and action icon each on their own line instead of forming one horizontal row per day. Static review of the prior `WeekDayCard`/`ClosetWeekDayCard` found no single, provable defect the way the Anatomy-of-a-Look grid bug had (that one was calculable: `flexBasis: '48.5%' × 2 + gap` exceeding 100% of the container's width). The row-level style code as written (`flexDirection: 'row'`, no `flexWrap` anywhere in the chain, a fixed-width date column, a `flex: 1` middle region, a fixed-width thumbnail) was structurally correct per React Native's ordinary flex rules in both card variants — including the plain-`View`-based `ClosetWeekDayCard`, which rules out `PressableScale`'s nested style array as the sole cause, since that variant didn't use it either. Rather than claim a root cause that was never actually isolated, both row components were rebuilt from scratch with deliberately simple, defensive layout code — flat style objects where feasible, explicit fixed widths rather than percentage-width primitives nested inside a `Pressable`/`Link` — which removes the bug's effect regardless of which exact prior pattern caused it.

**Honest update — that rebuild did not resolve it; the bug recurred on-device.** A second, independent static trace (a fresh read of the then-current row JSX, `PressableScale`, `AppScreen`, and every component in between) again found the row-level style objects themselves correct — `flexDirection: 'row'` genuinely present on the right container, siblings genuinely flat (not accidentally nested), no ancestor forcing `column` or a percentage width anywhere in the chain. The one structurally unusual thing in that chain: `PressableScale` doesn't forward `style` to the `Pressable` it wraps — only to an inner `Animated.View` that also carries an interpolated `opacity`/`transform` for touch feedback — meaning the row's layout-critical flex styles and its touch-animation styles shared one style array on one animated node. Nothing proved this was the actual cause, consistent with this project's own standard of not claiming a root cause that wasn't actually isolated — but it was the only non-default pattern left standing, so this pass removes it as a variable rather than trust a third static-only read: `PressableScale` here now carries only the hairline-divider style, and the three-column row is a separate, plain, non-animated `<View>` nested as its single child — the simplest possible layout primitive, with nothing else in the chain left that's even unusual. `gap` is eliminated throughout (replaced with explicit `marginRight`/`marginBottom` on individual children) so a Yoga/`gap` support discrepancy is also ruled out as a variable, not just the flex-direction chain. The four row/column style objects (`WEEK_DAY_ROW_STYLE`, `WEEK_CONTENT_COLUMN_STYLE`, `WEEK_TRAILING_COLUMN_STYLE`, `WEEK_DATE_COLUMN_WRAPPER_STYLE`) were pulled into a dependency-free `week-row-styles.ts` specifically so they can be unit-tested without the full React Native runtime (`components/cards/__tests__/week-row-primitives.test.ts` pins `flexDirection: 'row'` and the absence of `gap` as literal values — a regression that silently flips either fails immediately, without needing a native layout engine to catch it) — verified against a representative mixed planned/unplanned week in the iOS Simulator before this fix was considered done, not from source review alone.

### The row contract

Every day — planned or not — is exactly one row, three fixed regions, left to right:
- **Date** (`WeekDateColumn`, `components/cards/week-row-primitives.tsx`) — a fixed 48pt-wide column: a two-digit date numeral (the `numeric` role, Switzer Medium 22/26) over an abbreviated weekday (`metadata`, muted). Until Phase 02A this numeral actually rendered Semibold through the `sansMedium` defect. Today's numeral alone carries Swiss Vermilion — Week's one approved functional accent application, never the whole row or its background.
- **Content** (flexible, `flex: 1`) — an unplanned day shows "Unplanned" plus a compact weather badge when a forecast exists; a planned day shows a short editorial title (`lib/outfit-utils.ts`'s `buildEditorialOutfitTitle`, the exact same deterministic utility already used by Outfit Results — never a second title-shortening scheme) over its tier label and weather. The date/weekday are never repeated here.
- **Imagery/action** (fixed-width) — unplanned gets a plain `add` icon aligned right; planned gets a 56pt-wide `contentFit="contain"` thumbnail (reusing the existing cached sketch, `GeneratedSketchPanel`'s `compact` mode — no regeneration, ever) plus a small `more-horizontal` ellipsis button.

A fine `border`-color bottom divider separates days; there is no card box anywhere in this list. Row height is a `minHeight`, not a fixed height, so Dynamic Type can still grow a row — unplanned rows target ~68pt, planned rows ~100pt, both within the ranges this pass was scoped to.

### Contextual actions, not a bare destructive icon

The previous large "remove" X sitting directly beneath a planned outfit — disproportionately prominent for how rarely it's the intended action — is gone. Tapping the row's ellipsis opens `WeekDayActionsSheet` (`components/cards/week-day-actions-sheet.tsx`), the same slide-up-sheet convention used everywhere else in the app (`CreateSheet`/`ClosetItemSheet`/`ImmersiveViewerDetailSheet`): a plain hairline-divided action list, no per-row card. For an AI-recommended day: View outfit, Change outfit, Move to another day, Save to Looks (hidden once already saved), Remove from week (the one destructive-colored row). For a closet-sourced day there is no separate Outfit Details route to push to (the pieces ARE the real closet items already) — its row and its menu's "View outfit" both open the Immersive Viewer directly instead, and "Move to another day" is intentionally not offered for this origin yet (no closet-plan reassignment helper exists — a scoped, documented gap, not a silent omission).

"Move to another day" reuses the existing `WeekPickerModal` (already built for "add to week" elsewhere) plus `lib/week-plan-storage.ts`'s `assignOutfitToWeekDay` for the new day and `removeWeekPlan` for the old one — no new picker UI, no new day-assignment mechanism.

### Calendar header and navigation

`WeekScreen` keeps its "Your week." heading and adds a compact date-range line ("6–12 Dec 2026", `lib/week-days.ts`'s `formatWeekRange`) plus previous/next-week chevrons and a "Today" return action (shown only when not already on the current week). Switching weeks is pure client-side pagination over already-hydrated data — `useWeekPlan`'s hydrate loads the full planned set regardless of which week is displayed, so paging never triggers a refetch or a layout flash. `getNextSevenDays` gained an optional `weekOffset` parameter for this; a genuine, separate, previously-undiscovered off-by-one in that same function (`offset <= 7`, returning 8 days instead of 7) was fixed in the same change, since the new date-range header depended on it being exactly 7.

A full-width, solid "Plan my week" `PrimaryButton` sits beneath the seven-day agenda (not floating above it as a plain text heading, the original reported issue — it's an intentional action, styled like one) and is hidden only in the fully-empty-week state, where `EmptyState`'s own "Create a look" action already covers the same destination without a duplicate second button. Scoped deliberately: no bulk/auto week-generation capability exists anywhere in this codebase (confirmed by exhaustive grep before building anything), so this button links to the existing single-outfit `/create-look` flow rather than fabricating a new AI feature the request only conditionally asked for ("where the existing functionality supports…").

### What moved out of `lib/week-plan-storage.ts`

The pure date math (`getLocalDayKey`, `parseDayKey`, `getNextSevenDays`, `formatWeekRange`) now lives in `lib/week-days.ts`, a dependency-free module, specifically so it can be unit-tested directly — `week-plan-storage.ts` imports `lib/db/client.ts`, which pulls in `expo-sqlite`, a native module that can't run under vitest/Node (the same constraint `lib/db/__tests__/test-db.ts` already documents). `week-plan-storage.ts` re-exports both names so every existing call site keeps working unchanged.

### Weather

`lib/temperature-format.ts`'s new `formatTemperatureRangeCompact` drops the repeated unit letter ("12° / 1°", not "12°C / 1°C") — the preferred unit is already established in Settings, so restating it on every row is redundant per Editorial Copywriting. Still real forecast data only; a day with no forecast simply omits the badge, never a placeholder value.

## Wardrobe capture and detail

A real on-device review found "Add item to closet" and "Closet Item Detail" still reading as generic, form-first surfaces: a giant rounded modal filled with equally-weighted fields, a wall of horizontally-scrolling pill selectors, and a detail sheet with no top safe-area handling at all (sliding content under the Dynamic Island). Both were rebuilt around one shared presentation system so capture, review and detail read as the same product, not three.

### Capture — item-first, not form-first

Adding something to Vesture is **capture → review → save**, never a form-entry scroll. `SaveToClosetForm`'s capture state (no photo yet) is a plain list of rows — Library, Camera, Link, Enter manually — plus a deliberately separate "Add a fragrance instead" row, all equal-weight list items, not a cramped 3-pill row (the old row of `ActionPill`s is what produced a visible label-wrap bug once a fourth control needed to fit). Once a photo exists (or the user chooses manual entry), the screen becomes the **review** state: the image first, then grouped property rows, then a stable bottom Save action — never a long undifferentiated field list.

AI autofill fires automatically the moment a photo finishes uploading (`SaveToClosetModalContainer`'s own `useEffect`, mirroring the existing auto-fire pattern already used for garment-vs-fragrance detection) rather than waiting for a manual tap — by the time the review step renders, the fields are usually already filled in. This is **the same existing AI call**, just moved earlier in the flow; it does not add a new request, and a "Re-run AI autofill" text action stays available for a manual re-trigger.

### The shared Essentials / Styling details / Personal details grouping

`components/closet/wardrobe/WardrobePropertyList.tsx` is the one shared metadata presentation for Add to Closet's review step, Closet Item Detail's view mode, and its edit mode — not three separate layouts. Three sections, always in this order:
- **Essentials** — title, category, subcategory, brand, size, primary color, material. Always shown.
- **Styling details** — color family (the one deliberate visual exception: restrained circular swatches via `lib/outfit-color-swatch.ts`'s existing color-word → hex table, not a text row — functionally meaningful and visually clearer than a text label here), formality, weight, pattern, season, silhouette, plus lens shape/frame color for sunglasses only.
- **Personal details** — personal fit, notes.

Each row is `components/ui/property-row.tsx`'s `PropertyRow` — a label on the left, a value (or inline `TextInput` in edit mode) on the right, one hairline bottom divider, never a bordered box. An enum field (formality, weight, pattern, season, silhouette, personal fit, lens shape, frame color) is tappable and opens `components/ui/selection-sheet.tsx`'s `SelectionSheet` — a plain hairline-divided option list in the same slide-up-sheet convention as every other contextual sheet in the app (`CreateSheet`/`ClosetItemSheet`/`WeekDayActionsSheet`) — replacing the old horizontally-scrolling pill row entirely. A free-text field (title, brand, size, …) stays an inline, borderless row-level `TextInput`.

### Category-aware field presentation

Not every field applies to every item. `components/closet/wardrobe/wardrobe-field-groups.ts`'s `getWardrobeStylingFields`/`wardrobeItemHasPersonalFit` decide which Styling-details and Personal-fit rows actually render for a given category/subcategory — deliberately reusing the closet-matching engine's own garment-group taxonomy (`lib/closet-match-scoring.ts`'s `extractGarmentGroup`, backed by `lib/closet-match-taxonomy.ts`) rather than inventing a second, competing classification, the same precedent `lib/garment-illustration.ts` already set for resolving a category to an illustration. A watch drops silhouette/weight/pattern/formality; a bag and sunglasses drop silhouette and personal fit; sunglasses alone add lens shape/frame color. Add a new exclusion the same way — a small group-keyed set in that file — when a real category is found to need it; never gate on a hand-maintained list of raw category strings.

### Closet Item Detail — safe area and the hero image

`ClosetItemSheetView` is presented through RN's core `Modal` (`transparent={false}`, `animationType="slide"`), which on iOS opens its own native window — a separate native surface from the one the app's outer `SafeAreaProvider` measures. The prior version used no safe-area handling at all for its own top edge, which is what let content slide under the Dynamic Island. The fix is the same one already established for the Immersive Outfit Viewer and Add to Closet: a **nested `SafeAreaProvider` mounted inside the Modal's own content**, with a real `SafeAreaView` (`edges={['top','left','right','bottom']}`) around the screen — `useSafeAreaInsets()` called from a component that is merely a React descendant of the app's OUTER provider, but mounted inside this Modal, cannot be trusted to return real insets for this presentation.

The hero image is pinch-and-zoomable: tapping it opens `components/closet/wardrobe/ClosetItemImmersiveViewer.tsx`, a small, single-image viewer built on the EXACT SAME gesture engine the Immersive Outfit Viewer already uses (`components/ui/zoomable-image.tsx`'s `ZoomableImage` — pinch, pan while zoomed, double-tap, all already built and tested) rather than a second hand-rolled gesture implementation. Its chrome is deliberately smaller than the outfit viewer's (one close control, an optional title, no piece-list detail sheet) since there is only ever one image and no "pieces of a look" concept for a single garment.

### What this pass left untouched, honestly

- `components/closet/fragrance/SaveFragranceForm.tsx` and `FragranceItemSheetView.tsx` (fragrance's own multi-pill accord/vibe editing) were **not** redesigned — only how a user ROUTES into the fragrance path changed (a real "Add a fragrance instead" row in the capture state, replacing a floating underlined sentence). Fragrance's own field system is structurally different (multi-select accords/vibes, not the single-select wardrobe fields this pass's grouping covers) and was out of this pass's scope.
- "Move to another day"-style reassignment doesn't apply here, but the equivalent honest gap is: sunglasses are the only category with their own extra fields (lens shape/frame color) — a genuinely new accessory type (e.g. headwear with its own dimension) would need a new entry in `wardrobe-field-groups.ts`, not an assumption that today's groups are exhaustive.
- No new AI request was added anywhere in this pass — the one behavior change (AI autofill firing automatically instead of on a manual tap) reuses the exact same existing call, just moved earlier.

## Closet — the Editorial Wardrobe Library

The Closet is an inventory, not a lookbook — it reads as a catalogue of what the user owns, and the gallery is in the first viewport. One prominent "Closet." heading with a concise count line ("N pieces", or "M of N · Category" when filtered), a compact header toolbar (Search / Add / View / Tools as 40pt circular buttons), and the Clothing/Fragrances selector directly under the heading. The old sort SegmentedControl, type filter pill, full-screen Options accordion, and scroll-triggered floating Add pill are all gone — their capabilities moved, not removed:

- **Collection** (Clothing / Fragrances) — the top-level split, directly under the heading.
- **Organization** (grouped by category vs. most-recent-first) — in the View options sheet, alongside density.
- **Filters** (selected categories) — the same `CategoryFilterModal`, opened from the View options sheet.
- **Sort order** — the same two modes, toggled from the View options sheet.

### Density (Craft Pass 08)

The grid defaults to 3 columns and is adjustable to 2 (detailed editorial) or 4 (rapid scanning). 4 columns is only permitted where the viewport is wide enough (≥375pt) and the text size small enough (fontScale ≤1.3) — otherwise the requested 4 renders as 3, and the View options sheet says so rather than silently offering an unusable choice. The preference is persisted (`lib/app-settings-storage.ts`'s `closetDensity`, coerced on read — persisted data is untrusted) and survives restarts. Changing density preserves the **approximate visible garment and the current category**, not the raw scroll offset: the view tracks the first visible garment via `onViewableItemsChanged` and scrolls back to it after the re-chunk (instant re-chunk, no LayoutAnimation — the animation risk on a FlatList/SectionList outweighs the benefit). The grid math (`app/(app)/closet-grid-utils.ts`) is density-aware throughout — row chunking, cell width, short-final-row spacers — so a density change never reflows a tile's aspect ratio or crops a garment.

### Tools menu — two distinct actions, not six loose rows

The old Options accordion listed six actions in one undifferentiated stack. They now live in a compact tools sheet (`components/closet/ClosetToolsMenu.tsx`) under three headings that say what each action *is*:

- **Styling** — Style a piece (the canonical home is Create; this row navigates there fresh), Build from closet (opens the same canonical `GenerateOutfitsModal` configuration Create opens — never a second generation config or results route).
- **Analysis** — Wardrobe intelligence (the unified destination: deterministic score, breakdown, composition, strengths, gaps, imbalances, recent changes, and Vittorio/Alessandra recommendations — WP4, Craft Pass 09). The section heading was renamed in WP4: it used to read "Wardrobe intelligence", duplicating the row's own label; the heading now names the group and the row names the destination. The separate "Wardrobe Score" row is gone — its content lives inside the destination, so there is one entry point and one number.
- **Wardrobe tools** — Fit Check ("Does this work in my closet?") and Pair two items (associating garments, e.g. a matching jacket + trousers, unchanged behaviour).

The ≥10-eligible gating and the unlock hint survive, reworded to "Build from closet and Wardrobe intelligence". Actions run deferred from the sheet's `onDismissed`, the CreateSheet pattern, so a new screen or sheet never presents over a leaving one.

### Help Me Pick lives in Style a piece

"Help me pick an anchor" was the Closet's anchor-discovery entry point; it is now a "Help me choose" row in Style a piece's Starting Pieces entry options (empty state and add-piece menu alike), gated on closet readiness (≥10 items, ≥3 tops, ≥2 bottoms, ≥2 footwear). The modal mounts in `CreateLookRequestFormContainer` with `stayOnCurrentScreen`, so choosing a piece adds it to the brief in place — no second navigation, and no double-counted `timesAnchored` (the form's own `handleClosetItemSelected` records the anchor; the modal skips its own `recordAnchorUsed` in this mode). The capability was moved, not removed: the Closet no longer offers it, but Style a piece does, where the anchor is actually used.

## Wardrobe intelligence — Swiss Analytics (Craft Pass 09)

One destination, one number. The route is `/wardrobe-intelligence` (`app/(app)/WardrobeIntelligenceScreen.tsx`, re-exported by `app/(app)/wardrobe-intelligence.tsx`); the old ClosetAnalyzerModal and the separate Wardrobe Score screen are deleted, not kept alongside. The hero is the analysis `total_score`, which IS the Wardrobe Score composite from the same 40/35/25 engine (config v1.0.0) — the Wardrobe Score result supplies composition detail only, never a second number. The 40/35/25 weights are unaltered. The hook is `lib/wardrobe-intelligence/useWardrobeIntelligence.ts`: it loads the WP1b analysis and the Wardrobe Score result together and keeps the three operations distinct (below).

### What the screen answers, in order

Score (64pt serif numeral + band + the engine's own summary) → Recent changes (delta: previous → current, points, dimensions affected, plain-language reason; a methodology change is disclosed as such, never as a wardrobe change) → Breakdown (the five 0–10 dimensions from the shared stats projection) → Composition (category top list, colour distribution at family granularity in actual garment colours, formality/season/layering rows) → Balance (deficient/excess) → Wear (least-used, stated honestly as an anchor proxy) → Essentials → Versatility → Strengths → Gaps → Trend note → Stylist insights (Vittorio + Alessandra, flat hairline-divided rows) → Footer (the two actions + methodology line).

### Three operations, distinct in the UI and in cost

- **Open / load** — deterministic layers fresh from the snapshot, zero AI calls. Returning to the screen reloads silently underneath the existing numbers (no loading flash); the full loading state appears only on first open with nothing yet. Loading copy is one static line: "Reviewing your wardrobe." — no rotating messages.
- **Recalculate** — pull-to-refresh and the "Recalculate score & stats" link re-run the deterministic layers: free, offline, never touches the AI.
- **Refresh stylist insights** — the explicit paid action, one AI call (`forceRefresh`). It never fires on open. The footer states the cost plainly: "Refreshing insights uses one AI call. Recalculating is free and works offline."

### Honesty rules the screen is built on

- **Underutilized is an anchor proxy, stated as one.** `leastUsed` is never-anchored + never-matched; the UI says "Based on outfit anchors — Vesture doesn't track how often you wear a piece." Never "never worn."
- **Unknown is not negative.** Items without colour data are "unknown" in the distribution, not a gap; season-unclassified is shown the same way. Colour families render in their actual garment colours via the existing swatch map; unknown families render neutral.
- **Trend is always the on-device fallback stub** (neutral 50 + 5% penalty). The UI says so plainly. The retired "Trend score updates every 4 hours" copy (retired-backend behaviour) never reappears.
- **Below the ≥10 gate, the deterministic score and composition still show** with the unlock explanation. The gate protects the AI interpretation (generic advice on a tiny wardrobe wastes a paid call) and the analysis snapshot/delta chain — not the deterministic math.
- **No historical analysis data is deleted, reset, or re-created.** The snapshot table and both services are untouched by the UI consolidation; historical LLM scores are never reinterpreted or compared across methodologies.

### Layout language

Flat Swiss Analytics sections — eyebrow headings, generous vertical rhythm, hairline separators — not rounded stat-card grids, not decorative charts, no dense dashboard. Four `fontSize` literals, all in the same documented-exception class as the old screen's three (64pt serif hero numeral; 22pt serif band name; 13pt semibold score values ×2 — score numerals have no role that large, and semibold is reserved for scores). Vermilion (`theme.colors.accent`) only for the dimension bars, the impact scores, and the Recalculate link. Stylist recommendation rows are hairline-divided, not bordered cards; the low-priority flag survives as a "Lower priority" caption. No garment thumbnails — the sections are data, not imagery; the stylist avatars (40pt circles) are the only photos.

## Build from closet — the editorial lookbook ("The Wardrobe Edit")

A physical-device walkthrough found Build from closet still running on the previous architecture and card language on every surface: a slow, all-or-nothing wait before anything appeared, a legacy `ActivityIndicator`, a vertical stack of five fully-expanded cards, a second detail screen competing with the canonical one, generic fashion-model illustrations instead of the user's own likeness, and floating garment collages beside the figure. This section is the permanent record of what that investigation found and fixed.

### Progressive generation — the real bottleneck, traced to its actual cause

Two different generation implementations exist for this flow (the on-device "local-first" path, primary in production, and a backend fallback) and they were NOT equally progressive. The backend path was already job/poll-based for images (each outfit's sketch is its own row, the client polls independently) — the one genuinely blocking step there was the single structured-recommendation call, which by nature has to finish before anything can render (it returns all N outfits' text in one JSON response, a deliberate choice — see "One combined styling call" below). The on-device path, however, **awaited every outfit's sketch before `generateOutfitsLocally` returned at all** — the actual, confirmed root cause of "wait a long time before anything appears," not a hypothesis. Fixed: `generateOutfitsLocally` now returns immediately with every outfit `sketchStatus: 'pending'`, resolving each sketch asynchronously into a new shared registry (`lib/closet-ai/closet-sketch-job-registry.ts`) that the frontend polls via the exact same `closetService.getItemSketch(jobId)` interface it already used for the backend path — no frontend polling code needed to change, only the service layer's internal behavior.

**One combined styling call, by design.** The styling recommendations for all N outfits still come from a single AI call, not N separate ones — this was a deliberate architectural choice (requested explicitly: "generate the requested structured outfit recommendations through one efficient styling request, where supported") and is the right tradeoff: the alternative (N separate calls) would cost more and not meaningfully improve time-to-first-result, since the text response for one outfit is already fast relative to its illustration. Only the N **illustrations** are independent, parallel, and progressively delivered.

**Time-to-first-usable-outfit priority**: the first outfit's sketch now gets a dedicated generation lane on both paths, instead of sharing a concurrency-limited pool with two others from the very first tick — total concurrent generations never increases past the existing limit (3), this only reorders who gets priority within it.

**Outfit count (1/3/5)**: previously hardcoded to exactly 5 everywhere (`TARGET_OUTFIT_COUNT`, a module constant with no request field, no UI). Added as a real request field, threaded through both prompt builders and JSON schemas on both generation paths, surfaced via a compact `SegmentedControl` in the config sheet.

**Cancellation is honest about what it can and can't do.** The UI lets the user stop watching for remaining outfits (a client-side `isCancelled` flag that stops polling and hides the "N of M ready" indicator) — it does not, and cannot, un-submit an already-in-flight image-generation request to the provider. A cancelled outfit that happens to finish generating in the background is simply never surfaced to the UI again.

### Canonical Outfit Details, not a second screen

Build from closet's outfits now render through `LookResultCardView` — the same canonical presentation Results, Style a piece, Ask a stylist, and Tier Detail already use — via a new adapter, `lib/closet-outfit-to-recommendation.ts`, rather than reimplementing its own card and detail modal. The adapter sets `closetItemIds` on the synthesized recommendation to every real item's id, which is the exact signal `buildLabeledPieces`/`PiecesGrid` already use to render a piece as a direct wardrobe reference ("In your closet") rather than running fuzzy closet-match resolution — appropriate here specifically because every piece in a closet-generated outfit is already guaranteed real by construction (shortlist/enum-constrained selection, not free AI invention), so a "Best closet match"/"No closet match" state can never apply and never appears. There is no separate "Outfit Details" screen to tap through to for this flow — the lookbook page already is the full canonical presentation (illustration, pieces grid, stylist's note, actions), exactly matching how every other `LookResultCardView` caller in the app already works; inventing a second navigation layer here would have been the exact "competing detail screen" this pass was explicitly told to avoid.

The same legacy card (`ClosetOutfitCard`) had a second, previously undiscovered use — the Looks tab's "From your closet" favourites section. Migrated to a new compact row (`ClosetOutfitFavouriteCard`) consistent with the rest of this system; since no routed detail screen exists for a saved closet outfit (same architectural gap `ClosetWeekDayCard` already has), tapping it opens the Immersive Viewer directly rather than inventing a route.

### The swipeable lookbook

One outfit at a time, horizontally swipeable (a plain `pagingEnabled` `ScrollView`, page width measured via `onLayout` rather than assumed from the window, since `AppScreen`'s own horizontal padding would otherwise throw off swipe-offset math) — replacing the vertical stack of five fully-expanded cards. A minimal header shows a back control, the current index ("01 / 05"), and a collection-overview action. A discreet "N of M ready" indicator (tappable to stop remaining generation) appears only while more outfits are still generating, and never interrupts the currently displayed page — switching pages, or a background sketch arriving, never resets the user's position or forces them back to page one.

**Collection overview** (`ClosetOutfitOverviewGrid`): a two-column grid of the whole batch, reusing the already-generated images (a `VestureOrbit` placeholder for anything still pending, no new AI call to populate it) with a discreet retry on a failed tile. Tapping a completed outfit returns to that exact page in the lookbook. **Per-outfit retry** reuses the existing `updateOutfitAccessories` call with its hat/bag state passed back unchanged — a genuine no-op on item selection that still regenerates exactly that one outfit's sketch, so a targeted retry needed no new endpoint.

### Customize look

The previous always-visible Add hat / Add bag / Generate Variants controls (permanently taking space under every card, including the "tap 1-2 pieces to swap" instruction shown whether or not the user was swapping anything) are consolidated into one contextual sheet, opened only on demand. `LookResultCardView` gained an optional `onCustomize` prop for this — Build from closet is the only caller that wires it today, since it's the only context with a real wardrobe-constrained swap mechanism to offer. Scoped to exactly what the existing generation architecture supports (hat/bag toggle, a 1-2 item swap producing new variants) — a true "add any category from the wardrobe" browser would need new backend capability this pass didn't build, a documented gap rather than a silent one.

### Identity, illustration composition, and garment fidelity

**Identity reference was already correctly wired** into this flow from an earlier pass (`styleRefImageUrls`/`headshotImageUrl` threaded into both `generateOutfitSketch` (backend) and `generateClosetOutfitSketchLocally` (on-device)) — re-verified, not re-built. One real, previously-unwired bug was found and fixed: the on-device path's per-session headshot/subject-brief cache (`cachedHeadshotDataUrl`/`cachedSubjectBrief` in `closet-outfit-sketch-service.ts`) had a documented `resetSubjectBriefCache()` function that was never called anywhere in the repo — a profile photo or body-type edit silently had no effect on Build-from-closet illustrations until the app restarted. Now called from the single central `saveProfile` function (`contexts/app-session-provider.tsx`), so every profile save invalidates it.

**The floating-garment-collage bug had a verbatim, platform-wide root cause**, not a closet-specific one: the shared `STYLE_PREAMBLE` (`domain/ai-prompts/sketch-style-preamble.ts`, used by every outfit-sketch prompt builder — tier, trip, and closet-outfit sketches alike) asked for "Accessories... rendered as a clean flat-lay beside the figure." Replaced with an explicit one-subject, nothing-floating instruction — every accessory is worn on the figure exactly as a person would wear it, never a separate isolated object sharing the canvas. Fixed once, in the shared file, so every outfit-sketch caller benefits, not just this flow.

**Garment fidelity for this flow was already strongly enforced**, confirmed rather than assumed: the sketch prompt's `EXACT ITEM LIST`/verification hard-constraints already prevent the image model from adding, removing, or substituting a described piece, and `closet-outfit-sketch.prompts.ts`'s `constructionRule` already reads collar/button/neckline construction from real structured per-item metadata (not free interpretation). No changes were needed there. A separate layering gap WAS found and fixed: the shared top-layering-coordination rule (used by both the tiered and closet-only generation paths) allowed a "simple collared shirt whose collar can show at the neckline" under a visible knit layer — but a turtleneck has no open neckline a collar can show through at all, so the exception was letting a bulky, pointless shirt-under-turtleneck pairing through. Now a hard exception: under a turtleneck/mock-neck/roll-neck specifically, the layer underneath must be a plain tee or tank, never a collared shirt or polo.

**Wardrobe records are already the source of truth for this flow, by construction** — every selected piece resolves to a real `ClosetItem`, never a freely-narrated description that could drift from it. The contradictory-description reports (a styling paragraph naming a color the illustration doesn't show) describe a risk class that applies to freeform/open-ended recommendation, not to this shortlist-constrained path specifically; no closet-outfits-specific contradiction was found in this investigation.

### What this pass left untouched, honestly

- True server-side cancellation of an already-submitted image-generation request was not attempted — the provider call, once fired, runs to completion regardless of what the UI does afterward. Stated plainly above and in the UI copy, not implied otherwise.
- "Customize look" is scoped to what the existing API already supports (hat/bag toggle, a 1-2 item swap) — a general "browse and add any wardrobe category" picker was not built.
- A full app-wide pass re-auditing every remaining legacy card/pill/radius instance outside the files this change actually touched was not performed — this pass fixed the Build-from-closet journey specifically (including its one newly-discovered second usage in the Looks tab), not a repo-wide sweep.
- The Create sheet's `style-a-piece`/`build-from-closet` icons (`shirt`/`closet`) were checked and are already distinct, hand-picked icons, not a shared one — no change was needed there despite the initial report describing them as identical.

## Looks — the Editorial Collection

Phase 05 migrated this screen's tokens (typography roles, radii, controls) but did not change its information architecture — the oversized vertically stacked cards, the 400pt-minimum sketch, a repeated per-card "Add to week" button, two rows of pill filters, and a prominent red delete icon were all still there, now rendered with compliant tokens. This pass is the redesign, not a migration cleanup: the screen is a two-column editorial outfit gallery as the default browsing experience.

**The gallery.** Two explicit paired rows (`flexDirection: 'row'`, two `flex: 1` cells with a `gap` between them), never a single `flexWrap` container of percentage-width tiles — the same construction as PiecesGrid and the Closet gallery, and the same bug class if violated (the D20 wrap overflow). An odd final row gets an invisible `flex: 1` spacer. Each tile is a consistent portrait canvas with the complete outfit visible (`contain`, never cover-cropped — a cropped outfit illustration hides real content), a concise editorial title beneath it (`buildEditorialOutfitTitle`, deterministic — never an AI call for titles), and one restrained metadata line (formality · season; history tiles add the saved date, "Created Dec 7"). No card container around the tile — no surface, no border, no enclosing radius. The two image kinds exist because the two origins store sketches differently: AI outfits keep a remote sketch URL (`RemoteImagePanel`, 2:3 portrait); closet outfits keep a local generated sketch (`GeneratedSketchPanel`, 3:4 — its native ratio, kept rather than letterboxed into 2:3). A grid never mixes kinds within one section, so every row stays uniform. Browsing 50+ looks requires materially less scrolling than the single-column feed — that is the acceptance bar, measured on device.

**Tap goes to canonical Outfit Details, never the viewer by default.** Tapping a tile pushes the same `buildTierHref` the old card's title link built — the single canonical `LookResultCardView` — never a second parallel route. The Immersive Outfit Viewer is a deliberate image-inspection interaction from *within* Details, not the gallery's default destination. The one exception is closet favourites, which have no Outfit Details route (the pieces ARE the real closet items already — the same architectural gap the Week section records): tapping a closet tile opens the viewer directly. That is a deliberate gap, not an oversight, and it is recorded as an open decision — if a detail route is ever added for closet outfits, the tile's tap target changes with it.

**Secondary actions are contextual, never prominent.** Delete is never a red icon on the tile, and "Add to week" is not a button on every card. Both live in the tile's contextual menu (`LooksGalleryItemMenu`, the same BottomSheetModal + deferred-action pattern as `WeekDayActionsSheet`), reached by long-press anywhere on the tile or by the tile's small ellipsis control. Removing a favourite, deleting a history look, and removing a closet favourite are distinct actions with distinct labels — deleting a history look removes all tier cards of its request, and the menu says "Delete from history" so it is never confused with removing a favourite. The menu's actions run from `onDismissed`, after the sheet has fully exited — "Add to week" opens WeekPickerModal, another native presentation, which must never be presented over a sheet that is still leaving.

**One filter control, and the active filters stay visible.** The two rows of pill filters are replaced by a single Filter action opening one selection sheet holding Formality, Season, and Sort (Newest first / Oldest first). Filter and sort state are independent per tab — each collection keeps its own, so switching tabs never silently resets the other. The control shows the active filters as a concise summary ("2 — Smart casual · Winter") with a Clear action, and the Filter action itself fills with ink while anything is active. The summary rule is absolute: an active filter must always be visible, so the user never wonders why outfits disappeared. Items with no season (closet-generated favourites) are neither included nor excluded by a season filter.

**Returning from Details restores the gallery position.** The screen resets to Favourites on a fresh entry, but not on the focus that follows a return from a detail push — the tab and the ScrollView's offset are preserved, because the screen stays mounted in the stack and the reset is what would lose the position, not the navigation. A silent favourites refresh still runs on return so a removal made from the viewer is reflected.

**What this pass deliberately did not change.** No saved outfit or history record is deleted, reset, or re-created — the gallery is a presentation change over the same local-first data. Historical illustrations are never auto-regenerated to match Editorial Realism (watercolor or headless images stay as they are); any regeneration is explicitly initiated by Karim. The 50-look history retention rule stands, and the retention notice stays on the History tab. Saved dates and historical metadata are preserved in the data and shown on history tiles — they are not required on every tile. Closet favourites have no "Add to week" in their menu: no closet-plan assignment helper exists yet (the same documented gap as moving closet days in Week), so offering it would promise a flow that doesn't exist.

## Style a piece — the editorial brief

A physical-device walkthrough found this screen still running on the previous design language on every surface: an uppercase "New Style Brief" nav title plus a separate "Define Your Look" heading and explanatory sentence, an always-present "Starting piece · Fixed" card shown even on a completely empty form (a real bug, not a cosmetic quirk — the badge and the item count both fired off the array's length, never whether anything was actually populated), a dashed pill-shaped "Add Item" button, three oversized rounded formality cards with decorative icons (a magic-wand-style sparkle for "Smart Casual," a briefcase, a coffee cup), a rounded pill segmented control for look count, a large bordered "From Your Closet" card for one boolean, and four separately-collapsible sections (Season / Style Keywords / Optional Items / Additional Details) each repeating its own chevron-toggle chrome. The "Review request" button pointed at a two-step review screen that had already been deleted in an earlier pass — tapping it jumped straight to generation, the label was just stale.

The rebuilt hierarchy is seven plain sections, each introduced by a `sectionHeading` title ending in a period (Style a piece. / Starting pieces. / Formality. / Number of looks. / Closet-only pairing. / Preferences. / the primary action) — no separate nav title, no intro sentence repeating what the sections themselves already say.

### Starting pieces — image-first, and a dedicated hook

Deliberately built as its own hook and components (`useStartingPieces`, `StartingPiecesSection`, `StartingPieceTile`, `StartingPieceDetailSheet`) rather than extending the existing `useAnchorItemsForm`/`AnchorItemCard` — that pair is **shared with the "Ask a Stylist" flow** (confirmed via a direct grep of every import site before touching either file), and this redesign's empty-state/entry-point behavior is a deliberate, scoped change for this one screen, not a blanket change to a component another flow still depends on as-is. Ask a Stylist's own starting-piece picker is unchanged by this pass.

Empty state: a plain four-row list — Closet, Camera, Library, Describe — Closet listed first. Once any piece exists, the capture area becomes a compact 3-across grid (real wardrobe image or a plain shirt glyph, a shortened name via the same `shortenGarmentDisplayName` The Anatomy of a Look already uses — never a second AI call — and a brand line for closet-sourced pieces only) with a discreet dashed "Add piece" tile at the end, hidden once 5 pieces (the existing cap, unchanged) are reached. Tapping any tile opens one shared bottom sheet for inspect / edit description / replace photo (Library, Camera, or Closet again) / remove — the same sheet also hosts a fresh "Describe" entry, as a blank draft that's silently discarded if closed with no description and no photo ever added (the fix for the empty-form bug above: a describe-only draft never becomes a visible, populated-looking tile until it's actually given content). The one `useUploadedImage('anchor-item')` instance for the whole section (rather than one per card, as before) is matched to whichever piece it's filling via a target-id ref, consulted by two effects — one on the picker's local `image` (so the photo appears instantly, before the upload finishes) and one on its `uploadedImage` (the final persisted asset) — mirroring `AnchorItemCard`'s existing effect-driven update pattern one level up instead of reinventing it per tile. "Save this piece to my closet" (for a camera/library-photographed first piece that isn't already a real closet item) is preserved, now surfaced inside the detail sheet rather than as a permanent checkbox under every card.

### Formality — plain rows, remembered choice

Three plain checkable rows (Business / Smart casual / Casual, sentence case, a trailing check icon, no decorative icon — the sparkle and briefcase glyphs communicated nothing a label doesn't already say) replace the three oversized cards. Multi-select was already supported in state before this pass (`toggleTier` was already a real array toggle); only the visual treatment changed. The brief now defaults to Smart Casual alone (not all three tiers) and remembers the user's last formality + closet-only choice across sessions (`lib/app-settings-storage.ts`'s `lastStylingFormality`/`lastStylingClosetOnly`, hydrated once on mount and saved on every change) — but only for a genuinely fresh brief; a trip-day swap or a "build around this closet piece" deep link already carries its own deliberate route-driven values, which a remembered default must never silently override (gated by an explicit `rememberDefaults` flag computed in `app/create-look.tsx` from which route params are present, not inferred from the values themselves).

### Number of looks — honest about what the generation architecture actually does

Traced the real tiers/looks arithmetic before changing anything: today's generation is **additive**, not multiplicative — N selected tiers always produce exactly N outfits (one per tier), and the look-count picker (1–3) only ever applies when a single tier is selected, fanning out into that many separate same-tier variant requests. There is no code path anywhere that multiplies tiers × looks-per-tier; building one would mean extending the per-tier sketch schema to return several variants per call, or generalizing the single-tier variant-request-id machinery (`MultiLookResults.tsx` hard-assumes exactly one tier today) to fan out across every selected tier — and either would multiply paid image-generation requests, directly against this pass's own cost-discipline instruction. So the existing model is kept as-is and simply made honest in the UI instead of silently hidden: the compact `SegmentedControl` (already built for Build from closet's outfit-count picker, reused here rather than a second hand-rolled pill control) still governs 1–3 looks for a single-tier brief; selecting more than one tier replaces it with one explicit line ("One look per selected formality — N looks total") instead of just vanishing the control with no explanation. The primary button's label is always the true total (`Create look`, `Create 2 looks`, …), computed the same way in both cases.

### Closet-only pairing

One row, a native `Switch` — replacing the bordered "From Your Closet" card. No behavior change: the anchor piece was already exempt from closet-only constraint (confirmed in the shared prompt-rule comment, `domain/ai-prompts/outfits.prompts.ts`) and the structural id-based enforcement for complementary pieces was already correct; only the control's chrome changed.

### Preferences — one disclosure, not four

Season, Style, Accessories, and Additional instructions are now rows inside a single collapsible "Preferences." section instead of four separately-chevroned sections each repeating the same toggle chrome. Season gained an explicit "Automatic" option in a `SelectionSheet` (the same shared single-select sheet the wardrobe-detail redesign already uses) — it maps onto the pre-existing `selectedSeason: null` state, which already deferred to the live weather context's own season; no new season-inference logic was added, since the existing behavior already satisfied "use relevant weather context, never invented data." Style keeps the same six preset chips plus freeform text, just restrained (smaller, tucked inside the one disclosure) rather than its own section. Bag/hat lost their explanatory paragraphs ("We'll pick a bag type that suits the look," etc.) — self-explanatory checkboxes now that the actual enforcement (confirmed, not assumed: `buildOptionalItemsRule` in `domain/ai-prompts/outfits.prompts.ts` already treats an unchecked box as a hard FORBIDDEN, not a "stylist's discretion" default) doesn't need a sentence to explain it. Additional instructions is one compact multiline field with the exact placeholder "Occasion, preferences or anything to avoid…" and no second explanatory line beneath it.

### A sticky, safe-area-aware primary action

`AppScreen` gained an optional `footer` prop — content pinned below the scrollable area, inside the safe area, that never scrolls with the content (the scroll view's own bottom padding grows automatically so nothing renders underneath it). This is a new, reusable capability on the shared screen primitive, not a one-off absolutely-positioned view local to this screen; Style a piece is its first caller. The button is disabled until a real starting piece and at least one formality are present, and a local `isSubmitting` flag (set the instant the button is pressed, before the async weather-context load even starts) prevents a fast double-tap from pushing to the results screen twice.

### What this pass left untouched, honestly

- A true tiers × looks-per-tier multiplicative generation model was not built — see "Number of looks" above for why, and what it would actually require.
- The underlying "Automatic" season default still resolves through the live weather context's own season field, which (separately, pre-existing, and out of scope here) assumes the Northern hemisphere in one code path (`services/weather/weather-response-parser.ts`'s `getSeason`) even though a hemisphere-aware alternative already exists elsewhere in the codebase (`domain/seasonal/season-math.ts`'s `getFashionSeason`) — not touched, since correcting it is a weather-pipeline fix, not a Style a Piece UI change.
- Ask a Stylist's own starting-piece picker (`useAnchorItemsForm`/`AnchorItemCard`) was deliberately left exactly as it was — see "Starting pieces" above.

## Component patterns

**App-wide label/radius audit (ongoing)**: beyond the screens rebuilt in their own phases above, a direct sweep fixed every remaining standalone-uppercase-eyebrow-as-section-header instance found (trip packing-group headers, the outfit framework/piece-list group headers, several sheet titles mirroring the already-fixed `SourcePickerSheet` pattern, and primary CTA button labels in the Trip flow, the root `ErrorBoundary`'s Retry button, and the toast action label) and migrated their radius onto the shared scale. Genuine category/status chips (small pill-background badges next to their subject, e.g. trip-anchor category tags, slot-required/optional badges) were deliberately left alone — they're the kind of use DESIGN.md's `eyebrow` exception and chip pattern actually cover. `WardrobeScoreScreen` was left untouched — it already has its own pending full information-design rebuild tracked separately, and partial fixes there would read as inconsistent with that planned pass. Not every `borderRadius: 999` literal in the app has been individually re-verified as a genuine pill vs. an un-migrated ordinary button — the shared primitives (`PrimaryButton`, `ActionPill`, sheet patterns) are fixed and cover most call sites by composition, but a handful of screens with their own bespoke buttons may still carry the old radius and are a documented follow-up, not something this pass claims to have exhaustively finished.

**Home hero and below-the-fold content**: the hero stays the primary visual focus (full-bleed, the real selected outfit, Wear this / Another look). Its top line merges date and weather into one tappable row (e.g. "Monday, December 7 · 3°C · Partly cloudy") that opens the full forecast — no separate weather card. The title/subtitle block links into the existing tier-detail screen (garments + the stylist's reasoning) when a detail route exists for that outfit; closet-only outfits have none, same limitation `ClosetWeekDayCard` already accepts. Below the hero: a one-line italic weather-styling note only when the app actually has one to give (no card), a compact "Coming up" preview of the next upcoming planned days reusing Week's own date-column primitive, then the Fashion Trend Report link. "Build From My Closet" and "Ask a Stylist" are no longer promotional cards here — both live in the global Create sheet.

**Profile and Settings grouped rows**: `ProfileFormView`'s fields are grouped under `sectionTitle` headings (Personal appearance, Measurements, Style preferences, Regional preferences) as a plain hairline-divided row list, not boxed cards or full-width segmented controls. A short-value field (gender, fit preference, budget, warm-weather bottoms, temperature unit, hair color, skin tone, body type, weight distribution, fit tendency) is a tappable label/value row that opens the shared `PickerModal`; genuinely non-obvious fields carry a one-line `description` shown once inside that modal (progressive disclosure), not as permanent inline helper text under every row. Height and Weight stay real numeric inputs but collapse to a single summary row (e.g. "Height — 198 cm") until tapped. `ProfileSummaryCard` (the view-mode screen) lost its outer card entirely — headshot + rows + account info now read as one plain list. `SettingsScreen` keeps its card-per-tool structure (each section is a genuinely self-contained functional unit — a toggle, a migration action, a BYOK key — not just a text grouping) but every card/button/input now uses the shared `radius` scale instead of the old mixed 28/16/12 literals.

**Back control: `floatingBack` vs `backButton`**: superseded. An earlier version of this paragraph called `floatingBack` "the prevailing pattern" for secondary screens; that contradicted [Navigation — floating back vs. a permanent header](#navigation--floating-back-vs-a-permanent-header), which is the rule. State of the code at Phase 02A (verified by grep): no screen passes `floatingBack` to `AppScreen`. `backButton` (a permanent in-flow row) is used by Profile, Wardrobe Score and Generate Outfits. The standalone `FloatingBackButton` appears on four Trip screens (`TripModeScreen`, `TripAnchorsScreen`, `TripResultsScreen`, `packing-list`), and each of those also has its own in-flow back `Pressable`. That is the same redundant-overlap pattern the rule forbids, flagged in `docs/phase-02a-modal-contracts.md` for the Trip surfaces in 02B+. The rule: one back control per screen. `floatingBack` only for genuine full-bleed hero imagery with no other header.

**Week calendar row**: see the dedicated "Week — a disciplined editorial calendar" section below for the current contract (three-region row, the contextual actions sheet, date-range header/navigation). The brief version once written here described the row shape but not a real, isolated cause for the vertical-stacking regression a later on-device report actually showed — superseded by that section, which documents the rebuild honestly instead of repeating an unverified claim.


(Filled in as each pattern is actually rebuilt under this direction — garment galleries, outfit hero, category filters, navigation, buttons, sheets, stylist consultations, analytics, search, empty states, loading states, error handling. Until a pattern has its own entry here, follow the general principles above and the nearest already-migrated component.)

## Screen status

Tracked in `docs/design-migration-tracker.md` — the authoritative, per-screen record of what's been audited, redesigned, and verified on-device against this document. Update it as part of the same change that migrates a screen, not after the fact.
