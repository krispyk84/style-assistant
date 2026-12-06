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

## Why no custom typeface

Vesture uses the native system font (San Francisco on iOS) everywhere, including display text — a deliberate identity choice, not an oversight. A bespoke serif/sans pairing (the old "NewFit" AvenirNext+Didot combination) works against "native iOS simplicity." The `vesture.` wordmark (lowercase, trailing period, System font at a controlled weight/tracking — see [Wordmark](#wordmark)) is the one place brand identity lives outside body/heading text.

## Grid system

Vesture's grid is built from the spacing scale that already exists in `constants/theme.ts` — formalized here as enforceable rules, not reinvented with new numbers.

- **Content margin**: `spacing.lg` (20pt) fixed left/right on every screen. This is already how `AppScreen` works — the rule is: **never override it per-screen**. A composition that wants more drama uses full-bleed imagery that breaks the margin deliberately (see below), not a screen that quietly uses a different margin.
- **Base unit**: 4pt. Every spacing value in the scale (`xs:6, sm:10, md:16, lg:20, xl:28, xxl:36`) is a considered interval on that base, not arbitrary — use the token that matches the relationship you're expressing (see [Vertical rhythm](#vertical-rhythm)), never a bespoke pixel value.
- **Grid columns**: the closet/garment grid is 3 columns with `spacing.sm` (10pt) gutters — the established, correct density for garment thumbnails at phone width. Any new image grid (e.g. a future "Lookbook" grid) uses this same 3-column/10pt-gutter system by default; a different density is a deliberate exception, documented at the point of use.
- **Full-bleed break**: imagery that breaks the content margin (Home hero, outfit illustrations in large mode) extends to the physical screen edge — `0`, never a near-zero approximation. There is no "almost full-bleed."
- **Alignment, not centering**: left-align text blocks and content groups by default. Centering is reserved for single short elements in genuinely symmetrical contexts (the wordmark, a button label, a modal's icon+message). A screen's eyebrow/title/body stack starts at the content margin and stays there — it does not re-center for "impact."

## Typography

`components/ui/app-text.tsx`'s `AppText` is the canonical text primitive. Hierarchy is built from **size, weight, and spacing — never from boxes, pills, or background fills.**

| Variant | Size/Line height | Weight | Use |
|---|---|---|---|
| `hero` | 34/40 | 700 | Home's outfit title, screen-level statement |
| `heroSmall` | 28/34 | 700 | Secondary screen header |
| `display` / `title` | 22/28 | 600 | Section/card heading |
| `sectionTitle` | 17/22 | 600 | Sub-section heading |
| `body` | 17/22 | 400 | Default reading text |
| `link` | 15/22 | 500, underlined | Inline text link |
| `meta` | 12, sentence case | 600 | Small label/caption |
| `eyebrow` | 11, uppercase, tracked | 600 | Category label — **restricted use, see below** |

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

- Establish hierarchy through the size/weight table above, generous negative space, and alignment — not through adding a card, border, or background tint around "the important thing."
- No more than two weights visible in a single viewport's worth of text (e.g. 600 for the heading, 400 for the body) — a third weight reads as indecision, not emphasis.
- A headline earns `hero`/`heroSmall` only once per screen. Everything else is `display` or smaller — competing heroes flatten the hierarchy they're supposed to create.

## Vertical rhythm

Three spacing intervals cover nearly everything — pick the one that matches the relationship, don't invent a fourth:

- **`spacing.xs`–`spacing.sm` (6–10pt)**: between tightly related elements — a label and its value, an icon and its text.
- **`spacing.lg` (20pt)**: between a heading and its body, between unrelated rows in a list.
- **`spacing.xl`–`spacing.xxl` (28–36pt)**: between distinct sections of a screen — the boundary a reader should feel as "now we're talking about something else."

A screen with uniform 16pt gaps everywhere has no rhythm — vary the interval deliberately to signal grouping, exactly like a Swiss grid uses unequal module spacing to show relationship, not just fill space evenly.

## Image composition and cropping

Imagery is Vesture's actual content; these rules exist to protect it.

- **Never crop a garment's defining silhouette.** A `cover` crop is for trimming *backdrop*, not the subject — the prompt-level fix (sketches now fill ~85–90% of their own canvas) means a `cover` crop only removes a thin margin, never part of the outfit. If a crop would cut into a hem, collar, or shoe, the frame is wrong, not the crop mode.
- **Full-bleed** (Home hero, large-mode outfit sketches): `resizeMode/contentFit: 'cover'`, radius `none`, no border — the image IS the screen edge.
- **Thumbnails** (closet grid, horizontal strips): near-square, `radius.sm`–`radius.md`, `cover` — consistent crop behavior across every grid so browsing feels like one coherent archive, not mixed aspect ratios.
- **Garment detail / single item**: match the container to the image's real aspect ratio where practical rather than forcing a mismatched frame (e.g. a 2:3 portrait render in a 3:4 box always leaves a visible gap under `contain`) — prefer `cover` over introducing letterboxing.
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

## Component anatomy

- **Buttons**: `accent`-filled pill for the one primary action; text-weight (no fill) for everything secondary. Never more than one filled pill visible in the same viewport.
- **Lists**: hairline `border`-colored dividers between rows, not individual card boxes per row, unless the row is independently draggable/swipeable/tappable-as-a-unit (then it's a card, per [Surfaces](#surfaces--cards-are-not-the-default)).
- **Tags/chips**: pill shape reserved for genuine filter/selection chips (tappable, stateful) — not for displaying static metadata that reads fine as plain text.
- **Sheets**: `theme.colors.overlay` backdrop, `theme.colors.surface` fill, top corners only rounded (`radius.lg`), drag handle, no separate "header card" inside it.

## Interaction and motion

- Favor native primitives — `Pressable` with system-feeling opacity/scale feedback, native `Modal`/sheet transitions, `react-native-reanimated`/`Animated` for anything custom — never a library-look transition that doesn't match iOS's own feel.
- Haptics on confirm/save and tab changes; not on every tap.
- Touch targets: 44×44pt floor, including icon-only controls.
- Transitions exist to orient the user (where did this content come from, where is it going), not to decorate. A swipe between alternative looks, an expand-into-detail push, a sheet's slide-up — all purposeful; nothing is animated purely for flourish.
- Respect `AccessibilityInfo.isReduceMotionEnabled` — any non-essential transition (parallax, decorative scale/fade) degrades to an instant cut when the user has reduce-motion on; essential transitions (navigation push/pop, sheet present/dismiss) keep working, just without the extra flourish layered on top.

## Empty, loading, and error states

These get the same design attention as the "happy path" — a blank screen or a generic spinner is a finding, not acceptable filler.

- **Empty**: state the situation plainly and offer the one obvious next action — never a decorative illustration standing in for real content, and never silence (an empty Home before any outfit exists is still a composed screen, not a placeholder).
- **Loading**: `AnimatedLoadingBar`'s existing shimmer convention, sized to the content it's replacing (no layout jump when real content arrives) — never a generic centered spinner for content that has a known shape.
- **Error/failed**: state what happened in plain language; when a real underlying reason is available (see `GeneratedSketchPanel`'s `failedDetail` pattern), show it as fine print rather than hiding it behind a generic message. Always offer retry where retry is meaningful.

## Accessibility

- Dynamic Type: text scales from the `AppText` variant table, not fixed pixel sizes — verify at larger accessibility sizes that layouts reflow rather than clip.
- VoiceOver: every icon-only control carries an `accessibilityLabel`; images that convey information (not pure decoration) get a meaningful label (e.g. "Today's outfit: navy suit"), decorative/full-bleed photography that's redundant with adjacent text is marked `accessible={false}`.
- Contrast: `mutedText`/`subtleText` on `background`/`surface` must clear WCAG AA for their size; never drop below `subtleText`'s contrast for anything carrying real information (as opposed to a true decorative mark).
- Touch targets and reduce-motion: see [Interaction and motion](#interaction-and-motion).
- Safe area: always via `AppScreen`'s existing `SafeAreaView edges` handling — no manual status-bar-height math.

## Color

Unchanged from the existing token system — see the table below. The redesign's color work is **already done**; nothing in this expanded scope reopens it.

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
| `accent` | `= text` | `= text` | **Intentionally equals `text`.** No brand color, app-wide, from one token. |
| `inverseText` | `#FFFFFF` | `#000000` | Text on an `accent`/`text`-filled surface |
| `danger` | `#FF3B30` | `#FF453A` | The ONE semantic color exception — destructive actions and errors only |
| `dangerSurface` | `#FFF1F0` | `#3A1210` | Error banner/toast background |
| `overlay` | `rgba(0,0,0,0.5)` | `rgba(0,0,0,0.7)` | Modal backdrop |

**Never hardcode a color, font, or radius value in a component — always reference a token.**

### Radius

| Token | Value | Use |
|---|---|---|
| `none` | 0 | Full-bleed/edge-to-edge imagery — never rounded |
| `sm` | 6 | **Ordinary controls**: buttons, text inputs, segmented controls, action-pill rows |
| `md` | 8 | Garment thumbnails, large editorial imagery (0–8pt range) |
| `lg` | 16 | Native modal sheets (top corners only), the rare genuinely-prominent panel |
| `pill` | 999 | **Reserved** — genuine pill/circular shapes only: filter/selection chips, the central Create button. Not for ordinary buttons, inputs, or segmented controls. |

There is no `xl`. Per [Surfaces](#surfaces--cards-are-not-the-default), the question for any container bigger than `lg` is whether it should be a container at all, not what radius to give it.

### Icons

`components/ui/app-icon.tsx` — hand-drawn Streamline-style (14×14 viewBox, stroke-based); kept over SF Symbols (no official bridge, `expo-symbols` still beta). 14–16px inline, 18–22px standard UI, 24px+ emphasis. Structural only — never decorative; sparkle/wand glyphs reserved for genuine AI-action affordances.

## Wordmark

`vesture.` — lowercase, System font, controlled weight (500–600, never `hero`-weight bold) and tight-but-readable letter-spacing, the trailing period baseline-aligned with the lowercase letters (not a separate oversized dot). Implemented as a typographic component (`AppText`-based), not an image asset — crisp at any size, and themes correctly between light/dark via the standard `text` token rather than a baked-in color. Used at brand moments only (splash, onboarding, Settings/About, centered in the Home header) — never as a body or heading face elsewhere.

## Outfit sketch illustration style — "Vesture Editorial Realism"

Governs every AI-generated outfit illustration (tier results, trip days, closet-generated outfits, paired closet-item sets). Lives in `domain/ai-prompts/sketch-style-preamble.ts` (outfit/figure sketches) and `domain/ai-prompts/closet-item-sketch.prompts.ts` (single/paired product sketches) — both share the same visual system.

> A sophisticated, hand-rendered fine-art illustration — not a cartoon, not a flat vector, not a literal photograph. Confident linework beneath a restrained, subtly painterly finish; fabric rendered with real weight and drape, construction detail (lapels, stitching, buttons, texture) faithful to the actual garment. The figure stands in a natural, relaxed, confident pose, shown head to footwear, against a seamless near-white to very light neutral-grey studio backdrop — no paper grain, no decorative wash, no environment. Only a soft, natural grounding shadow beneath the feet. Consistent subject scale and framing, composed for an immersive edge-to-edge mobile display. No text, borders, logos, or watermarks.

Two rendering tiers, by subject-identity source:
1. **No headshot on file** (current, shipped): a generic figure, head included, matched to the profile's existing `hairColor`/`skinTone` fields via `domain/closet/body-type-severity.ts`'s `buildSubjectRenderingBrief` — plain text-to-image generation (`generateImage`).
2. **Headshot on file** (not yet built): the figure's face should resemble the user's actual uploaded headshot, generated via `/v1/images/edits` + `input_fidelity: 'high'` — the headshot as the base image, the new outfit/scene as the edit prompt. Expect materially lower reliability than a haircut edit (a much larger transformation of pose/clothing/background/art-style) — always fall back to tier 1 on failure, never surface a broken image.

**Known open issue**: head-to-body proportion on tall/muscular profiles has had three rounds of prompt-level fixes (height ratio, shoulder-width anchor, proximity-boosted negative instructions) and still shows a visibly undersized head in real testing. Next lever to try is the model itself (`gpt-image-2.6-flare` vs. the current default `gpt-image-2.6-sunburst` for `outfitSketchModel`) rather than further prompt tuning — see `lib/ai/model-config.ts`.

## Component patterns

**App-wide label/radius audit (ongoing)**: beyond the screens rebuilt in their own phases above, a direct sweep fixed every remaining standalone-uppercase-eyebrow-as-section-header instance found (trip packing-group headers, the outfit framework/piece-list group headers, several sheet titles mirroring the already-fixed `SourcePickerSheet` pattern, and primary CTA button labels in the Trip flow, the root `ErrorBoundary`'s Retry button, and the toast action label) and migrated their radius onto the shared scale. Genuine category/status chips (small pill-background badges next to their subject, e.g. trip-anchor category tags, slot-required/optional badges) were deliberately left alone — they're the kind of use DESIGN.md's `eyebrow` exception and chip pattern actually cover. `WardrobeScoreScreen` was left untouched — it already has its own pending full information-design rebuild tracked separately, and partial fixes there would read as inconsistent with that planned pass. Not every `borderRadius: 999` literal in the app has been individually re-verified as a genuine pill vs. an un-migrated ordinary button — the shared primitives (`PrimaryButton`, `ActionPill`, sheet patterns) are fixed and cover most call sites by composition, but a handful of screens with their own bespoke buttons may still carry the old radius and are a documented follow-up, not something this pass claims to have exhaustively finished.

**Home hero and below-the-fold content**: the hero stays the primary visual focus (full-bleed, the real selected outfit, Wear this / Another look). Its top line merges date and weather into one tappable row (e.g. "Monday, December 7 · 3°C · Partly cloudy") that opens the full forecast — no separate weather card. The title/subtitle block links into the existing tier-detail screen (garments + the stylist's reasoning) when a detail route exists for that outfit; closet-only outfits have none, same limitation `ClosetWeekDayCard` already accepts. Below the hero: a one-line italic weather-styling note only when the app actually has one to give (no card), a compact "Coming up" preview of the next upcoming planned days reusing Week's own date-column primitive, then the Fashion Trend Report link. "Build From My Closet" and "Ask a Stylist" are no longer promotional cards here — both live in the global Create sheet.

**Profile and Settings grouped rows**: `ProfileFormView`'s fields are grouped under `sectionTitle` headings (Personal appearance, Measurements, Style preferences, Regional preferences) as a plain hairline-divided row list, not boxed cards or full-width segmented controls. A short-value field (gender, fit preference, budget, warm-weather bottoms, temperature unit, hair color, skin tone, body type, weight distribution, fit tendency) is a tappable label/value row that opens the shared `PickerModal`; genuinely non-obvious fields carry a one-line `description` shown once inside that modal (progressive disclosure), not as permanent inline helper text under every row. Height and Weight stay real numeric inputs but collapse to a single summary row (e.g. "Height — 198 cm") until tapped. `ProfileSummaryCard` (the view-mode screen) lost its outer card entirely — headshot + rows + account info now read as one plain list. `SettingsScreen` keeps its card-per-tool structure (each section is a genuinely self-contained functional unit — a toggle, a migration action, a BYOK key — not just a text grouping) but every card/button/input now uses the shared `radius` scale instead of the old mixed 28/16/12 literals.

**Back control: `floatingBack` vs `backButton`**: `floatingBack` (a scroll-triggered overlay pill) is the prevailing, consistent pattern across every other content-forward secondary screen (results, tier detail, create-look, stylist chooser, generate-outfits, trip day variants) — each starts with a short `heroSmall` title immediately followed by the real content, where a permanent back row would just add clutter above that title; verified via a direct audit of every `floatingBack` call site in the app (confirmed: all of them follow this same shape, none reported as broken). `backButton` (a permanent in-flow row) is for the one confirmed exception, Profile — its content (headshot/summary rows) sits close enough to the top that the floating pill was overlapping it on scroll, a real reported bug, fixed by switching to `backButton`.

**Week calendar row** (`components/cards/week-row-primitives.tsx`, used by `WeekDayCard` and `ClosetWeekDayCard`): a disciplined calendar list, not a stack of cards. Every day is one row — a fixed-width date column (day number + short weekday), a hairline `border`-color bottom divider, no card box. An unplanned day is a single compact line ("Unplanned" + weather, tappable straight into the create flow); a planned day adds its title/tier, an inline save action, and a small `radius.md` thumbnail when a sketch is available — never the previous full edge-to-edge sketch card. Both day-card variants (AI-recommended vs. closet-only) share this exact row shape so the list reads as one consistent calendar regardless of which produced the outfit.


(Filled in as each pattern is actually rebuilt under this direction — garment galleries, outfit hero, category filters, navigation, buttons, sheets, stylist consultations, analytics, search, empty states, loading states, error handling. Until a pattern has its own entry here, follow the general principles above and the nearest already-migrated component.)

## Screen status

Tracked in `docs/design-migration-tracker.md` — the authoritative, per-screen record of what's been audited, redesigned, and verified on-device against this document. Update it as part of the same change that migrates a screen, not after the fact.
