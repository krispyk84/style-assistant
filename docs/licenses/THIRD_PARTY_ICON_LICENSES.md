# Third-party icon licenses

Vesture bundles a small, hand-picked subset of SVG path data from two external icon families, embedded directly as `react-native-svg` JSX in `components/outfit-anatomy/GarmentCategoryIllustration.tsx` — the same "paths embedded directly, no runtime fetch" pattern `components/ui/app-icon.tsx` already uses for its own (Streamline) icon set. No npm package from either family is installed; only the individual path data for the icons actually used was copied in, per "avoid bundling the entire library if only a subset is needed."

Both licenses require the copyright notice to be retained wherever the software (including these icon assets) is redistributed. This file is that notice.

## Hugeicons Free

- Source: https://github.com/hugeicons/hugeicons
- License: MIT (`LICENSE.md` at the repo root — the entire repository, including the free icon set used here, is MIT licensed)
- Copyright (c) 2025 Hugeicons

Icons used (path data copied from `icons/<name>.svg` at commit-time `main`; color hardcoding removed in favor of a `color` prop, and rendered at `strokeWidth={1.2}` instead of the source's 1.5. The path geometry itself is unmodified):

`suit-01`, `vest`, `shirt-01`, `t-shirt`, `turtle-neck`, `cardigan`, `hoodie`, `shorts-pants`, `sneaker`, `shoes`, `socks`, `belt`, `watch-01`, `handbag`, `backpack-01`, `briefcase-business`, `hat`, `sunglasses`, `tie`.

## Tabler Icons

- Source: https://github.com/tabler/tabler-icons
- License: MIT (`LICENSE` at the repo root)
- Copyright (c) 2020–2026 Paweł Kuna

Icons used (path data copied from `icons/outline/<name>.svg`; color hardcoding removed and rendered at `strokeWidth={1.5}` instead of the source's 2. The path geometry itself is unmodified):

`jacket`.

## Why not SVGRepo

The brief that prompted this integration named svgrepo.com's clothing collections as a permitted supplementary source "where necessary," conditioned on verifying each individual asset's license first. SVGRepo aggregates icons from many different uploaders under a mix of licenses (CC0, CC-BY, MIT, and others) per-icon, with no single blanket grant for the collection — verifying each candidate icon's specific license reliably, at the volume this integration needed, isn't something that could be done with confidence here. Hugeicons and Tabler Icons were sufficient for every category that had a suitable asset in either; the remaining categories (see `lib/garment-illustration.ts`'s comment on hand-drawn fallbacks) use Vesture's own original, hand-authored line art instead of reaching into a mixed-license aggregator for them.

## Everything else

Any `GarmentCategoryIllustration` category not listed above (`blazer`, `coat`, `shorts`, `loafers`, `boots`, `scarf`, `pocket-square`, `other`) is Vesture's own original SVG path data — no external source, no license obligation beyond the project's own.

_Re-verified Phase 02A (2026-12-07): the 19 Hugeicons + 1 Tabler names above match the `// Hugeicons "…"` / `// Tabler "…"` source comments in `GarmentCategoryIllustration.tsx` one-for-one; `polo` reuses `t-shirt` and `denim` reuses `shorts-pants`, so no unlisted asset is embedded._
