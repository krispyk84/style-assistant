# Switzer

Vesture's official typeface (see `DESIGN.md`'s Typography section).

- **Source**: [Fontshare](https://www.fontshare.com/fonts/switzer) (Indian Type Foundry).
- **License**: ITF Free Font License (FFL) v2.0 — free for personal and commercial use, including embedding in mobile applications, with no attribution required. Full text in `LICENSE.txt` in this directory.
- **Bundled weights** (static OTF, not the variable font): Light, Regular, Italic, Medium, Semibold, Bold. Chosen to cover every weight actually used in Vesture's typography system (`constants/theme.ts`'s `fontFamilies`) — Thin/Extralight/Extrabold/Black were not bundled since nothing in the design system calls for them.
- **Registered via** the `expo-font` config plugin in `app.config.ts` — these files are embedded into the native iOS bundle at build time (`UIAppFonts` / Info.plist), not loaded asynchronously at JS runtime, so there's no loading flash on startup.
- **Internal PostScript names** (verified with `fontTools`, used verbatim as React Native `fontFamily` values): `Switzer-Light`, `Switzer-Regular`, `Switzer-Italic`, `Switzer-Medium`, `Switzer-Semibold`, `Switzer-Bold`.
