# Third-party icon licenses

Vesture bundles a small, hand-picked subset of SVG path data from two external icon families, embedded directly as `react-native-svg` JSX in `components/outfit-anatomy/GarmentCategoryIllustration.tsx` and in `components/ui/app-icon.tsx` — the same "paths embedded directly, no runtime fetch" pattern. No npm package from either family is installed; only the individual path data for the icons actually used was copied in, per "avoid bundling the entire library if only a subset is needed."

Both licenses require the copyright notice to be retained wherever the software (including these icon assets) is redistributed. This file is that notice.

## Hugeicons Free

- Source: https://github.com/hugeicons/hugeicons
- License: MIT (`LICENSE.md` at the repo root — the entire repository, including the free icon set used here, is MIT licensed)
- Copyright (c) 2025 Hugeicons

### In `components/outfit-anatomy/GarmentCategoryIllustration.tsx`

Icons used (path data copied from `icons/<name>.svg` at commit-time `main`; color hardcoding removed in favor of a `color` prop, and rendered at `strokeWidth={1.2}` instead of the source's 1.5. The path geometry itself is unmodified):

`suit-01`, `vest`, `shirt-01`, `t-shirt`, `turtle-neck`, `cardigan`, `hoodie`, `shorts-pants`, `sneaker`, `shoes`, `socks`, `belt`, `watch-01`, `handbag`, `backpack-01`, `briefcase-business`, `hat`, `sunglasses`, `tie`.

### In `components/ui/app-icon.tsx` (CP03B, Dec 8, 2026)

Icons used (path data transcribed from `@hugeicons/core-free-icons@4.4.0`, `dist/cjs/<Name>Icon.js`; color hardcoding removed in favor of a `color` prop, rendered at the source's native `strokeWidth={1.5}` via the `strokeWidth` prop. The path geometry itself is unmodified. `bookmark-filled` reuses `bookmark-01`'s path with a fill instead of a stroke — no second icon.):

`home-01`, `calendar-01`, `user`, `wardrobe-01`, `settings-01`, `chevron-left`, `chevron-right`, `chevron-up`, `chevron-down`, `arrow-left-01`, `arrow-right-01`, `cancel-01`, `plus-sign`, `plus-sign-circle`, `delete-01`, `bookmark-01`, `pencil-edit-01`, `camera-01`, `switch-camera`, `upload-01`, `image-01`, `archive-01`, `refresh`, `full-screen`, `heart`, `thumbs-up`, `thumbs-down`, `star`, `tick-01`, `checkmark-circle-01`, `circle`, `magic-wand-01`, `sparkles`, `view`, `view-off`, `layers-01`, `clock-01`, `alert-02`, `tag-01`, `message-01`, `search-01`, `exchange-01`, `link-01`, `sun-01`, `sun-cloud-01`, `cloud`, `cloud-rain`, `snowflake`, `cloud-lightning`, `shirt-01`, `information-circle`, `more-horizontal`, `luggage-01`, `logout-01`, `t-shirt`, `mic-01`.

Note: `shirt-01` and `t-shirt` appear in both lists — the illustration copies are an earlier Hugeicons revision (their geometry differs slightly from the 4.4.0 paths used in `app-icon.tsx`). Both are valid Hugeicons glyphs under the same MIT license; unifying the revision is a follow-up, not a licensing gap.

The two brand-mark icons in `app-icon.tsx` (`apple`, `google`) are NOT Hugeicons — they keep their Streamline 3.0 free paths (CC-BY-4.0, see below).

## Tabler Icons

- Source: https://github.com/tabler/tabler-icons
- License: MIT (`LICENSE` at the repo root)
- Copyright (c) 2020–2026 Paweł Kuna

Icons used (path data copied from `icons/outline/<name>.svg`; color hardcoding removed and rendered at `strokeWidth={1.5}` instead of the source's 2. The path geometry itself is unmodified):

`jacket`.

## Streamline 3.0 Free (brand-mark exceptions only)

- Source: https://www.streamlinehq.com
- License: CC-BY-4.0

`components/ui/app-icon.tsx` keeps exactly two Streamline paths — the `apple` and `google` brand marks on the sign-in buttons. They have no Hugeicons equivalent (Hugeicons' `apple.svg` is the fruit; its `google.svg` is a stroke "G"), so they are permanent exceptions to the Hugeicons set. Path data embedded directly, rendered in the legacy 14×14 viewBox; geometry unmodified. Everything else in `app-icon.tsx` is Hugeicons Free (above).

## Why not SVGRepo

The brief that prompted this integration named svgrepo.com's clothing collections as a permitted supplementary source "where necessary," conditioned on verifying each individual asset's license first. SVGRepo aggregates icons from many different uploaders under a mix of licenses (CC0, CC-BY, MIT, and others) per-icon, with no single blanket grant for the collection — verifying each candidate icon's specific license reliably, at the volume this integration needed, isn't something that could be done with confidence here. Hugeicons and Tabler Icons were sufficient for every category that had a suitable asset in either; the remaining categories (see `lib/garment-illustration.ts`'s comment on hand-drawn fallbacks) use Vesture's own original, hand-authored line art instead of reaching into a mixed-license aggregator for them.

## Everything else

Any `GarmentCategoryIllustration` category not listed above (`blazer`, `coat`, `shorts`, `loafers`, `boots`, `scarf`, `pocket-square`, `other`) is Vesture's own original SVG path data — no external source, no license obligation beyond the project's own.

_Re-verified Phase 02A (2026-12-07): the 19 Hugeicons + 1 Tabler names above match the `// Hugeicons "…"` / `// Tabler "…"` source comments in `GarmentCategoryIllustration.tsx` one-for-one; `polo` reuses `t-shirt` and `denim` reuses `shorts-pants`, so no unlisted asset is embedded._
