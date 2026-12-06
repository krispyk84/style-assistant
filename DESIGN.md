# Vesture Design System

> Referenced from `CLAUDE.md`. This is the single source of truth for Vesture's visual and interaction language — read it before touching any UI code. It documents the Vesture Editorial Redesign: editorial minimalism, monochromatic chrome, immersive photography, native iOS feel.

## Philosophy

Vesture should feel like a personal styling studio and fashion magazine, not a wardrobe management dashboard. **The clothing, outfit sketches, and photography are the focal points. The interface recedes.**

A load-bearing distinction: **"monochromatic" describes the chrome, not the content.** Backgrounds, text, icons, buttons, and navigation carry no color at all — white/black/grey only. Garment photography and generated outfit illustrations carry full, natural color. The interface should never compete with what the user is actually looking at.

Avoid: gradients (except a functional legibility scrim under text over imagery — never decorative), colorful dashboard widgets, excessive cards, unnecessary shadows, decorative AI iconography (sparkles, magic wands used as flourish rather than function), glass/blur used purely for decoration, oversized greetings, fake status bars in mockups, generic AI-generated interface patterns.

## Why no custom typeface

Vesture previously used AvenirNext + Didot (the "NewFit" redesign). The Editorial Redesign drops both in favor of the native system font (San Francisco on iOS) everywhere, including hero/display text. This is a deliberate identity choice, not an oversight: "native iOS simplicity" was an explicit design goal, and a bespoke serif/sans pairing works against it. The `vesture.` wordmark (lowercase, trailing period) is the one place brand typography lives outside the system font — used at brand moments (splash, onboarding, About/Settings, and centered in the Home header), never as a body or heading face.

## Tokens

All tokens live in `constants/theme.ts` (static light-mode default, used by components that don't call `useTheme()`) and `constants/themes.ts` (`lightTheme`/`darkTheme`, consumed via `useTheme()`). **Never hardcode a color, font, or radius value in a component — always reference a token.**

### Color

| Token | Light | Dark | Use |
|---|---|---|---|
| `background` | `#FFFFFF` | `#000000` | Screen background |
| `surface` | `#FFFFFF` | `#121212` | Card/sheet fill (relies on `border`, not a fill-color shift, to read as distinct from `background`) |
| `subtleSurface` | `#F7F7F7` | `#1C1C1E` | Secondary fill — inputs, inactive pills, thumbnail placeholders |
| `card` | `#FFFFFF` | `#121212` | Same as `surface` today — kept as a separate token in case a future screen needs them to diverge |
| `border` | `#E5E5EA` | `#2C2C2E` | Hairline dividers, card outlines — the PRIMARY way regions are separated, not fill color |
| `text` | `#1C1C1E` | `#F5F5F7` | Primary text/icons |
| `mutedText` | `#6E6E73` | `#98989D` | Secondary text |
| `subtleText` | `#8E8E93` | `#636366` | Tertiary text, placeholders |
| `accent` | `= text` | `= text` | **Intentionally equals `text`.** Buttons, active tab, links are neutral ink, not a brand color. This is how "no accent color" is achieved app-wide from one token. |
| `inverseText` | `#FFFFFF` | `#000000` | Text on an `accent`/`text`-filled surface (e.g. a primary button's label) |
| `danger` | `#FF3B30` | `#FF453A` | The ONE semantic color exception — destructive actions and errors only, matching iOS systemRed. Never decorative. |
| `dangerSurface` | `#FFF1F0` | `#3A1210` | Error banner/toast background |
| `overlay` | `rgba(0,0,0,0.5)` | `rgba(0,0,0,0.7)` | Modal backdrop |

### Typography

`components/ui/app-text.tsx`'s `AppText` component is the canonical text primitive — always prefer it over a raw `Text` with inline font styles. Variants (loosely mapped to Apple's HIG Dynamic Type scale):

| Variant | Size/Line height | Weight | Use |
|---|---|---|---|
| `hero` | 34/40 | 700 | Screen-level header |
| `heroSmall` | 28/34 | 700 | Secondary screen header |
| `display` / `title` | 22/28 | 600 | Card/section heading — functionally identical today (an artifact of dropping the serif face that used to distinguish them); a future cleanup may consolidate the two variants |
| `sectionTitle` | 17/22 | 600 | Section heading |
| `body` | 17/22 | 400 | Default body text |
| `link` | 15/22 | 500, underlined | Inline text link |
| `meta` | 12, uppercase | 600 | Small label/tag |
| `eyebrow` | 11, uppercase, tracked | 600 | Category label above a heading |

**Every `fontFamily: theme.fonts.sansMedium` (or `.serif`) usage outside `AppText` must carry an explicit `fontWeight` alongside it** (`'600'` for `sansMedium`, `'700'` for `serif`-as-heading) — `'System'` carries no weight of its own the way the old font FILES did; weight is now a separate style property. This was swept across the codebase when the tokens changed; any new code must follow the same pairing.

### Spacing

`constants/theme.ts`'s `spacing` scale (unchanged from before — already consistent): `xs: 6, sm: 10, md: 16, lg: 20, xl: 28, xxl: 36`.

### Radius

New token, `constants/theme.ts`'s `radius` scale — **restrained use of rounded corners** per the redesign brief:

| Token | Value | Use |
|---|---|---|
| `none` | 0 | Full-bleed/edge-to-edge imagery — never rounded |
| `sm` | 8 | Small controls, tags |
| `md` | 12 | Standard cards, inputs |
| `lg` | 16 | Large cards, sheets |
| `xl` | 24 | Prominent panels |
| `pill` | 999 | Genuine pill shapes — buttons, chips, segmented controls |

Existing components still carry their original ad-hoc literal radius values (17 distinct values were in use before this token existed) — migrating a screen to this scale happens as that screen is otherwise touched, not as a single blind rename.

### Icons

`components/ui/app-icon.tsx` — a hand-drawn Streamline-style icon set (14×14 viewBox, stroke-based), kept over SF Symbols: there's no official Apple↔React Native SF Symbols bridge, and Expo's `expo-symbols` is still beta. Icon sizes used across the app: 14–16px inline/small, 18–22px standard UI, 24px+ for emphasis (tab bar, empty states). Icons are structural (navigation, actions, state) — never decorative. Sparkle/magic-wand glyphs are reserved for genuine AI-action affordances (e.g. "generate"), never used as flourish.

### Image aspect ratios

- **Home hero (today's outfit)**: full-bleed, edge-to-edge, ~60–75% of the content viewport (excludes status bar/tab bar chrome from that calculation). No radius.
- **Outfit sketch panels elsewhere** (results, saved looks, trip days): large mode uses a tall portrait frame; should trend toward `resizeMode: 'cover'` and edge-to-edge framing rather than letterboxed `contain` inside a rounded panel, per "immersive, edge-to-edge" — a per-screen migration, see `components/generated/GeneratedSketchPanel.tsx`.
- **Thumbnails** (closet grid, upcoming strip): square or near-square, `radius.sm`–`radius.md`.

### Animation & interaction

- Keep existing `AnimatedLoadingBar`/shimmer timing conventions (`components/generated/AnimatedLoadingBar.tsx`) — no changes here are part of the redesign.
- Haptics: use sparingly, on confirm/save actions and tab changes — not on every tap.
- Touch targets: minimum 44×44pt (HIG floor), even for small icon-only controls.
- Dark mode: must be a genuine parallel treatment (true/near black, not a dimmed light theme) — always validate both via `useTheme()`, never assume light.

## Implementation approach (decided, not revisited per-screen)

No new styling dependency. Refine the existing hand-rolled `theme.ts`/plain-RN-Views approach:
- **Shopify Restyle**: rejected — Shopify is sunsetting it as part of leaving React Native (Sept 2026).
- **Expo UI** (real native SwiftUI components): rejected for now — stable only at Expo SDK 56+; this app is on SDK 54. Worth a separate conversation if/when the app upgrades, not bundled into this redesign.
- **Expo Router native tabs**: rejected for now — only available as `expo-router/unstable-native-tabs` at this SDK; stable path needs SDK 58+. `expo-router/ui`'s headless tab primitives are the fallback if more native tab-bar fidelity is wanted without that risk.
- **SF Symbols**: rejected — no official bridge; `expo-symbols` is still beta. Keep the hand-drawn icon set.

## Outfit sketch illustration style — "Vesture Editorial Realism"

Governs every AI-generated outfit illustration (tier results, trip days, closet-generated outfits). Lives in `domain/ai-prompts/sketch-style-preamble.ts`, shared by every sketch prompt builder that imports it.

> A sophisticated, hand-rendered fine-art illustration — not a cartoon, not a flat vector, not a literal photograph. Confident linework beneath a restrained, subtly painterly finish; fabric rendered with real weight and drape, construction detail (lapels, stitching, buttons, texture) faithful to the actual garment. The figure stands in a natural, relaxed, confident pose, shown head to footwear, against a seamless near-white to very light neutral-grey studio backdrop — no paper grain, no decorative wash, no environment. Only a soft, natural grounding shadow beneath the feet. Consistent subject scale and framing, composed for an immersive edge-to-edge mobile display. No text, borders, logos, or watermarks.

Two rendering tiers, by subject-identity source:
1. **No headshot on file**: a generic figure, head included, matched to the profile's existing `hairColor`/`skinTone` fields — no identity to preserve, so plain text-to-image generation (`generateImage`) is sufficient.
2. **Headshot on file**: the figure's face should resemble the user's actual uploaded headshot, generated via `/v1/images/edits` + `input_fidelity: 'high'` (the same mechanism the Haircut try-on feature already uses) — the headshot as the base image, the new outfit/scene as the edit prompt. Expect materially lower reliability than a haircut edit (a much larger transformation of pose/clothing/background/art-style, not a localized change) — always fall back to tier 1's generic treatment on failure, never surface a broken image.

This replaced a prior, deliberately engineered **headless mannequin** approach (`HEADLESS_GUARD`) that avoided rendering a face at all, because uncontrolled face generation was unreliable without any identity signal. That constraint is now lifted in favor of an explicit identity signal (a real photo, or profile-matched generic traits) rather than removing the problem by removing the head.

## Component patterns

(To be filled in as each pattern is built/touched during the redesign — garment galleries, outfit hero, category filters, navigation, buttons, sheets, stylist consultations, analytics, search, empty states, loading states, error handling. Until a pattern has its own entry here, follow the general principles above and the nearest existing component in `components/ui/`.)
