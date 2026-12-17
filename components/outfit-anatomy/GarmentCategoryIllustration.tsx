import Svg, { Circle, G, Path } from 'react-native-svg';

import type { GarmentIllustrationKey } from '@/lib/garment-illustration';

// ── Monochromatic garment-category illustrations ─────────────────────────────
//
// DESIGN.md's "The Anatomy of a Look" → "Closet-first garment imagery"
// section. Locally bundled SVG line art — one per garment group in
// lib/garment-illustration.ts's GARMENT_ILLUSTRATION_KEYS. Used only as the
// fallback a `GarmentTile` renders in place of a real photo — never
// generated at runtime, never fetched over the network, no AI involved. No
// fill, no gradients, no color beyond the single ink tone the caller passes
// in, per the Swiss Editorial "monochromatic, restrained" rule.
//
// Most categories use real, professionally-designed icons from two MIT-
// licensed families (Hugeicons Free, Tabler Icons) — path data copied in
// directly (the same "embed paths, no runtime parsing" pattern
// components/ui/app-icon.tsx already uses for its own icon set), hardcoded
// stroke colors replaced with the `color` prop, otherwise unmodified. See
// docs/licenses/THIRD_PARTY_ICON_LICENSES.md for the full attribution this
// MIT usage requires, and exactly which icon came from which source. A
// category with no suitable asset in either family (blazer, coat, shorts,
// loafers, boots, scarf, pocket square) falls back to Vesture's own
// original hand-authored line art instead — see that doc's "Why not
// SVGRepo" note for why a third, mixed-license source wasn't used to close
// that gap.

type IllustrationProps = {
  color: string;
};

// ── Hand-authored originals (100×100 viewBox) ────────────────────────────────

// Lighter than the original pass's 3/1.8/0.45 — on-device testing found the
// bolder weight read as "heavy" for an editorial placeholder rather than a
// real photo's own natural line weight (DESIGN.md's "Closet-first garment
// imagery").
const STROKE = 2;
const ACCENT_STROKE = 1.2;
const ACCENT_OPACITY = 0.35;

function Primary({ d, color }: { d: string; color: string }) {
  return <Path d={d} stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
}

function Accent({ d, color }: { d: string; color: string }) {
  return (
    <G opacity={ACCENT_OPACITY}>
      <Path d={d} stroke={color} strokeWidth={ACCENT_STROKE} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </G>
  );
}

function Original({ children }: { children: React.ReactNode }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100">
      {children}
    </Svg>
  );
}

function Blazer({ color }: IllustrationProps) {
  return (
    <Original>
      <Primary color={color} d="M37 20 L22 31 L28 39 L34 30 L34 78 L66 78 L66 30 L72 39 L78 31 L63 20 L56 25 Q50 30 44 25 Z" />
      <Accent color={color} d="M44 32 L40 60 M56 32 L60 60 M46 66 L46 70 M54 66 L54 70" />
    </Original>
  );
}

// Rebuilt (Round 3 visual-regression pass) — the original path was
// Blazer's own shape stretched longer with a center hem notch; with no
// silhouette cue distinguishing it from a blazer (no belt, no genuinely
// longer A-line body), it read as a jumpsuit, not an overcoat (an
// on-device-reported issue, confirmed by screenshot, not a hypothetical).
// This one keeps Blazer's proven shoulder/sleeve construction (the same
// visual language every other hand-authored silhouette here uses) but
// reaches much further down, flares at the hem, and adds a belt line and
// two long seam lines -- the combination that actually reads as "long
// outer layer," not just "a bigger blazer." A closed, shallow
// shawl-collar top edge (not a deep lapel notch) avoids reading as a
// plunging neckline.
function Coat({ color }: IllustrationProps) {
  return (
    <Original>
      <Primary color={color} d="M37 14 L22 25 L28 33 L34 24 L34 55 L29 91 L71 91 L66 55 L66 24 L72 33 L78 25 L63 14 Q50 20 37 14 Z" />
      <Accent color={color} d="M29 60 L71 60 M46 20 L43 86 M54 20 L57 86" />
    </Original>
  );
}

function Shorts({ color }: IllustrationProps) {
  return (
    <Original>
      <Primary color={color} d="M30 18 L70 18 L71 56 L58 56 L54 40 L46 40 L42 56 L29 56 Z" />
      <Accent color={color} d="M50 22 L50 38" />
    </Original>
  );
}

function Loafers({ color }: IllustrationProps) {
  return (
    <Original>
      <Primary color={color} d="M16 64 Q18 52 34 50 L58 50 Q72 50 80 60 L84 65 L84 70 L16 70 Z" />
      <Accent color={color} d="M38 54 Q46 58 38 64 M44 58 L52 58 L52 62 L44 62 Z" />
    </Original>
  );
}

// Rebuilt (Round 3 visual-regression pass) — the original path drew a
// vertical shaft sitting atop a separate triangular wedge that never
// fused into a recognizable boot (no heel, no toe curve, no ankle
// articulation); it read as a roof/tent shape, not footwear (confirmed
// by screenshot). This is a real side-profile silhouette instead: a
// back shaft, a rounded heel, a flat sole, and a toe curving up into the
// vamp/ankle opening -- the standard minimal-pictogram boot shape.
function Boots({ color }: IllustrationProps) {
  return (
    <Original>
      <Primary color={color} d="M28 18 L28 60 L22 66 L20 78 Q20 82 24 82 L80 82 Q84 82 84 77 L84 66 Q84 56 74 50 L58 42 L58 30 Q58 22 50 20 Z" />
      <Accent color={color} d="M28 25 L28 56 M50 32 L50 66 M24 78 L80 78" />
    </Original>
  );
}

// Rebuilt — the original blob shape ("a loose loop") didn't read as a
// scarf at all (an on-device-reported issue, not a hypothetical). A
// recognizable scarf silhouette needs the two things this one has: a
// wrap around the neck and two hanging ends of different lengths, with
// fringe at the tips.
function Scarf({ color }: IllustrationProps) {
  return (
    <Original>
      {/* The wrap, looped around the neck */}
      <Primary color={color} d="M22 24 Q50 10 78 24 Q64 30 50 28 Q36 30 22 24 Z" />
      {/* The knot where the wrap meets the two tails */}
      <Accent color={color} d="M44 26 L44 34 Q50 38 56 34 L56 26" />
      {/* Left tail, shorter */}
      <Primary color={color} d="M42 32 L36 72 Q36 76 40 76 L48 76 Q50 76 50 72 L48 32 Z" />
      {/* Right tail, longer and draped */}
      <Primary color={color} d="M52 32 L56 86 Q56 90 60 90 L66 90 Q68 90 68 86 L62 32 Z" />
      {/* Fringe at each tail's end */}
      <Accent color={color} d="M38 76 L38 82 M44 76 L44 83 M58 90 L58 96 M64 90 L64 95" />
    </Original>
  );
}

// Package 04 (#19): the earlier pocket square — a rectangle with one
// diagonal — read as a generic envelope icon (Round 6). Redrawn as what a
// pocket square actually looks like worn: a breast-pocket welt with the
// folded silk's points rising above its edge.
function PocketSquare({ color }: IllustrationProps) {
  return (
    <Original>
      <Primary color={color} d="M18 54 L82 54 L78 84 L22 84 Z" />
      <Primary color={color} d="M26 54 L36 28 L46 48 L56 22 L65 46 L74 32 L76 54" />
      <Accent color={color} d="M36 28 L40 54 M56 22 L54 54 M74 32 L70 54 M24 62 L76 62" />
    </Original>
  );
}

function Other({ color }: IllustrationProps) {
  return (
    <Original>
      <Primary color={color} d="M50 16 Q54 16 54 22 L50 26 L46 22 Q46 16 50 16 Z M50 26 L18 46 L26 54 L50 42 L74 54 L82 46 Z" />
    </Original>
  );
}

// ── Hugeicons Free / Tabler Icons (24×24 viewBox, MIT — see
// docs/licenses/THIRD_PARTY_ICON_LICENSES.md) ────────────────────────────────

function Vendored({ children }: { children: React.ReactNode }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 24 24" fill="none">
      {children}
    </Svg>
  );
}

function VPath({ d, color, strokeWidth = 1.2 }: { d: string; color: string; strokeWidth?: number }) {
  return <Path d={d} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
}

// Hugeicons "suit-01"
function Suit({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M6.00233 3.99988C4.44888 4.04668 3.52231 4.21993 2.88101 4.86123C2.00233 5.73991 2.00233 7.15413 2.00233 9.98255L1.99762 16.0001C1.99762 18.8286 1.99762 20.2428 2.8763 21.1215C3.75498 22.0001 5.16919 22.0001 7.99762 22.0001H15.9976C18.826 22.0001 20.2403 22.0001 21.1189 21.1215C21.9976 20.2428 21.9976 18.8286 21.9976 16.0001L22.0023 9.98255C22.0023 7.15413 22.0023 5.73991 21.1236 4.86123C20.4823 4.21993 19.5558 4.04668 18.0023 3.99988" />
      <VPath color={color} d="M17.9976 3.99988L16.9382 6.03993C15.9374 7.93246 15.4371 8.87873 14.6835 8.98535C14.5531 9.0038 14.4208 9.00468 14.2902 8.98798C13.5353 8.89147 13.0227 7.87885 11.9976 5.99988L15.9976 1.99988L17.9976 3.99988Z" />
      <VPath color={color} d="M5.99762 3.99988L7.05704 6.03993C8.0578 7.93246 8.55818 8.87873 9.31176 8.98535C9.44217 9.0038 9.5744 9.00468 9.70504 8.98798C10.4599 8.89147 10.9725 7.87885 11.9976 5.99988L7.99762 1.99988L5.99762 3.99988Z" />
      <VPath color={color} d="M17.9976 3.99988L14.9976 21.9999" />
      <VPath color={color} d="M5.99762 3.99988L8.99762 21.9999" />
      <VPath color={color} d="M15.9976 1.99988H7.99762" />
    </Vendored>
  );
}

// Hugeicons "vest"
function Vest({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M4.51046 10.8307C6.9018 9.18607 7.10283 6.5528 6.37584 4.78313C6.07534 4.05166 5.92509 3.68592 6.00595 3.4945C6.29496 2.81042 8.36823 2.2903 9.00002 2L13.1722 11.7263C13.7687 13.1852 14.067 13.9147 13.9873 14.6637C13.9076 15.4127 13.4621 16.0664 12.571 17.3738L10.1303 20.9552C9.34647 22.1053 8.9197 22.2198 7.62956 21.715L5.30629 20.8059C4.23506 20.3867 4.00004 20.0761 4.00004 18.9185V11.7372C4.00004 11.1831 3.98581 11.1916 4.51046 10.8307Z" />
      <VPath color={color} d="M12 8.99367L15 2C15.6318 2.2903 17.705 2.81042 17.994 3.4945C18.0749 3.68592 17.9247 4.05166 17.6242 4.78313C16.8972 6.5528 17.0982 9.18607 19.4895 10.8307C20.0142 11.1916 20 11.1831 20 11.7372V18.9185C20 20.0761 19.7649 20.3867 18.6937 20.8059L16.3704 21.715C15.0803 22.2198 14.6535 22.1053 13.8697 20.9552L12 18.2117" />
      <VPath color={color} d="M9 2L15 2" />
    </Vendored>
  );
}

// Hugeicons "shirt-01"
function Shirt({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M6 9V16.6841C6 18.4952 6 19.4008 6.58579 19.9635C7.89989 21.2257 15.8558 21.4604 17.4142 19.9635C18 19.4008 18 18.4952 18 16.6841V9" />
      <VPath color={color} d="M5.74073 12L3.04321 9.38915C2.34774 8.71602 2 8.37946 2 7.96123C2 7.543 2.34774 7.20644 3.04321 6.53331L5.04418 4.59664C5.39088 4.26107 5.56423 4.09329 5.77088 3.96968C5.97753 3.84607 6.21011 3.77103 6.67526 3.62096L8.32112 3.08997C8.56177 3.01233 8.68209 2.97351 8.76391 3.02018C8.84573 3.06686 8.87157 3.2013 8.92324 3.47018C9.19358 4.87684 10.4683 5.94185 12 5.94185C13.5317 5.94185 14.8064 4.87684 15.0768 3.47018C15.1284 3.2013 15.1543 3.06686 15.2361 3.02018C15.3179 2.97351 15.4382 3.01233 15.6789 3.08997L17.3247 3.62096C17.7899 3.77103 18.0225 3.84607 18.2291 3.96968C18.4358 4.09329 18.6091 4.26107 18.9558 4.59664L20.9568 6.53331C21.6523 7.20644 22 7.543 22 7.96123C22 8.37946 21.6523 8.71602 20.9568 9.38915L18.2593 12" />
    </Vendored>
  );
}

// Hugeicons "t-shirt" — also used for `polo` (no dedicated collared-polo
// asset in either licensed family; a soccer-jersey icon exists but would
// mislabel a golf/collared polo, so the plain tee reads more honestly as a
// parent-category fallback).
function Tee({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M5.99756 12V17.6841C5.99756 19.4952 5.99756 20.4008 6.58285 20.9635C7.24789 21.6028 9.6154 21.9785 11.9925 21.9991C14.3085 22.0192 16.6337 21.7022 17.4021 20.9635C17.9874 20.4008 17.9874 19.4952 17.9874 17.6841V12" />
      <VPath color={color} d="M5.72228 14.022C4.8566 13.7083 3.22971 13.4394 2.49588 12.7032C1.48592 11.69 2.13864 10.3201 3.37707 7.73891C3.93449 6.5771 5.00094 5.72243 6.24362 5.38452C6.41238 5.33863 6.55884 5.23314 6.65592 5.08755L7.93933 3.08867C7.97639 3.03309 8.02343 2.98533 8.08061 2.95084C8.65909 2.60195 10.0921 1.99998 11.9925 1.99998C13.8929 1.99998 15.2321 2.60195 15.8105 2.95084C15.8677 2.98533 15.9148 3.03309 15.9518 3.08867L17.2721 5.0687C17.3692 5.21429 17.5156 5.31978 17.6844 5.36567C18.9271 5.70358 19.9451 6.45012 20.5026 7.61193C21.8937 10.1413 22.5105 11.6707 21.5005 12.6839C20.7667 13.4201 19.1174 13.7116 18.2517 14.0253" />
      <VPath color={color} d="M6.50098 5.49998L10.7345 8.79261C11.3409 9.26419 11.644 9.49998 12.001 9.49998C12.358 9.49998 12.6611 9.26419 13.2675 8.79261L17.501 5.49998" />
      <VPath color={color} d="M9.50098 2.99998L11.001 8.99998M14.501 2.99998L13.001 8.99998" />
    </Vendored>
  );
}

// Hugeicons "turtle-neck" — the best available stand-in for the broader
// `knitwear` group (crewnecks, jumpers, turtlenecks alike); no dedicated
// plain-crewneck asset exists in either licensed family.
function Knitwear({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M6.9618 13.0591L4.56841 20.2197C4.42904 20.6366 4.35936 20.8451 4.18712 20.9399C3.82412 21.1398 2.32946 20.8084 2.07132 20.4251C1.9625 20.2635 1.99464 20.0483 2.05892 19.6178L3.61592 9.19215C3.88106 7.41681 4.29884 6.86652 5.93466 6.12499L9 4.51741V3.01007C9 2.17768 9.17499 2.00517 10.0076 2.00517L13.9924 2C14.825 2 15 2.17251 15 3.0049V4.51224L18.0653 6.12499C19.7012 6.86652 20.1189 7.41682 20.3841 9.19215L21.9411 19.6178C22.0054 20.0483 22.0375 20.2635 21.9287 20.4251C21.6705 20.8084 20.1759 21.1398 19.8129 20.9399C19.6406 20.8451 19.571 20.6366 19.4316 20.2197L17.0382 13.0591" />
      <VPath color={color} d="M6.5 10C6.66613 10.9968 6.87572 11.9958 6.95911 13.0034C7.15045 15.3153 7 17.683 7 20C7 21.6547 7.34533 22 9 22H15C16.6547 22 17 21.6547 17 20C17 17.683 16.8495 15.3153 17.0409 13.0034C17.1243 11.9958 17.3339 10.9968 17.5 10" />
      <VPath color={color} d="M9 5C10.8 6.33333 13.2 6.33333 15 5" />
    </Vendored>
  );
}

// Hugeicons "cardigan"
function Cardigan({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M6.5 16L5 21H2L2.88566 7.71504C2.95649 6.65269 3.58507 5.70746 4.53738 5.23131L9 3C10.4175 4.59466 13.5825 4.59466 15 3L19.4626 5.23131C20.4149 5.70746 21.0435 6.65269 21.1143 7.71504L22 21H19L17.5 16" />
      <VPath color={color} d="M6 9L7 19L8 21H16L17 19L18 9" />
      <VPath color={color} d="M8.5 3.5C8.5 3.5 8.5 7.37324 11.2949 8.73146C11.6964 8.92661 12 9.30782 12 9.7543V21" />
      <VPath color={color} d="M15.5 3.5C15.5 3.5 15.5 8 12 9" />
    </Vendored>
  );
}

// Hugeicons "hoodie"
function Hoodie({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M17.6408 12C17.54 12.7452 17.5796 13.5006 17.6588 15.0114L18 19.522C18 20.2289 17.8802 20.6065 17.2451 20.9476C14.6324 22.3508 9.3676 22.3508 6.75491 20.9476C6.11985 20.6065 6 20.2289 6 19.522L6.34125 15.0114C6.42039 13.5006 6.45996 12.7452 6.3592 12" />
      <VPath color={color} d="M14 17C14 17.8748 14.419 18.419 15 19M10 17C10 17.8748 9.58097 18.419 9 19" />
      <VPath color={color} d="M7.39989 6.89742L11.2824 8.7472C11.6362 8.91573 11.8131 9 12 9C12.1869 9 12.3638 8.91573 12.7176 8.7472L16.6001 6.89742C17.4594 6.48802 17.8891 6.28332 17.9821 5.75891C18.0751 5.2345 17.8026 4.92615 17.2575 4.30943C14.5363 1.23019 9.46367 1.23019 6.74246 4.30943C6.19745 4.92614 5.92494 5.2345 6.01794 5.75891C6.11095 6.28332 6.5406 6.48802 7.39989 6.89742Z" />
      <VPath color={color} d="M14 6L12 9L10 6" />
      <VPath color={color} d="M6.38367 6.5C5.0338 6.76655 3.82669 8.0197 2.98877 9.14157C2.45198 9.86027 2.18359 10.2196 2.05065 10.8834C1.9177 11.5473 2.05787 12.1008 2.33819 13.2079L3.63742 18.3389C3.86713 19.2461 5 19.1109 6 18.102M17.6163 6.5C18.9662 6.76655 20.1733 8.0197 21.0112 9.14157C21.548 9.86027 21.8164 10.2196 21.9494 10.8834C22.0823 11.5473 21.9421 12.1008 21.6618 13.2079L20.3626 18.3389C20.1329 19.2461 19 19.1026 18 18.6065" />
    </Vendored>
  );
}

// Tabler "jacket" (strokeWidth 2 in source — lightened to match the rest of
// this build's thinner editorial linework)
function Jacket({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} strokeWidth={1.5} d="M16 3l-4 5l-4 -5" />
      <VPath color={color} strokeWidth={1.5} d="M12 19a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2v-8.172a2 2 0 0 1 .586 -1.414l.828 -.828a2 2 0 0 0 .586 -1.414v-2.172a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v2.172a2 2 0 0 0 .586 1.414l.828 .828a2 2 0 0 1 .586 1.414v8.172a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2" />
      <VPath color={color} strokeWidth={1.5} d="M20 13h-3a1 1 0 0 0 -1 1v2a1 1 0 0 0 1 1h3" />
      <VPath color={color} strokeWidth={1.5} d="M4 17h3a1 1 0 0 0 1 -1v-2a1 1 0 0 0 -1 -1h-3" />
      <VPath color={color} strokeWidth={1.5} d="M12 19v-11" />
    </Vendored>
  );
}

// Hugeicons "shorts-pants" — reused for both `trousers` and `denim` (no
// dedicated jeans asset in either licensed family); `shorts` keeps its own
// hand-drawn (visibly cropped) silhouette above since this one reads as
// full-length trousers.
function Trousers({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M10.9876 15.1231L10.2566 20.2254C10.0233 21.8538 9.63333 22.1467 8.0011 21.9433L3.79203 21.4186C2.20615 21.221 1.90147 20.854 2.0244 19.2605L2.76037 9.72027C2.81727 8.98263 2.84572 8.61382 2.91847 8.25272C3.10263 7.33855 3.61242 6.53567 3.82223 5.63542C3.94435 5.11145 3.90106 4.55591 3.90106 4.01893C3.90106 2.34611 4.25316 2 5.92579 2H18.0742C19.7468 2 20.0989 2.34611 20.0989 4.01893C20.0989 4.55591 20.0557 5.11145 20.1778 5.63542C20.3876 6.53567 20.8974 7.33855 21.0815 8.25272C21.7973 11.8057 21.6973 15.6526 21.9756 19.2605C22.0985 20.854 21.7938 21.221 20.208 21.4186L15.9989 21.9433C14.3667 22.1467 13.9767 21.8538 13.7434 20.2254L13.0124 15.1231" />
      <VPath color={color} d="M9 13.5C9.76053 14.2605 10.1976 15 11.3284 15H12.6716C13.8024 15 14.2395 14.2605 15 13.5" />
      <VPath color={color} d="M4 5H20" />
      <VPath color={color} d="M3 11C7 11.0068 7 7.00225 7 5" />
      <VPath color={color} d="M17 5C17 7.00225 17 11.0068 21 11" />
    </Vendored>
  );
}

function Denim({ color }: IllustrationProps) {
  return <Trousers color={color} />;
}

// Hugeicons "sneaker"
function Sneakers({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M1.5 15V11C1.5 8.3572 2.27604 7.0078 2.80267 6.26817C2.92438 6.09724 3.1235 6 3.33333 6C3.70152 6 3.99247 6.3018 4.07177 6.66135C4.2683 7.55235 4.91032 8.5 6.5 8.5C8.22121 8.5 9.07834 6.89528 9.70879 5.59803C9.88707 5.23117 10.2577 5 10.6655 5C10.8834 5 11.0961 5.06607 11.2756 5.18948L19 10.5C22 11.5 22.5 13 22.5 15" />
      <VPath color={color} d="M19 10.5C19 11 18.5 12 17 12.1429C15.009 12.3325 14 14 14 15" />
      <VPath color={color} d="M1.5 13V15C1.5 16.4142 1.5 17.1213 1.93934 17.5607C2.37868 18 3.08579 18 4.5 18H19.5C20.9142 18 21.6213 18 22.0607 17.5607C22.5 17.1213 22.5 16.4142 22.5 15H8.74264C7.94699 15 7.18393 14.6839 6.62132 14.1213L6.37868 13.8787C5.81607 13.3161 5.05301 13 4.25736 13H1.5Z" />
      <VPath color={color} d="M13.396 6.70409L12.1541 8.26457M15.5001 8.5002L14.5589 9.8023" />
    </Vendored>
  );
}

// Hugeicons "shoes" — generic low-cut formal shoe, closest available asset
// for `formal_shoes` (no dedicated oxford/derby-specific asset).
function FormalShoes({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M22.5 15H1.5V7.33333C1.5 7.14924 1.64924 7 1.83333 7C1.93825 7 2.03705 7.0494 2.1 7.13333L2.42669 7.56892C3.10235 8.4698 4.16274 9 5.28885 9C6.64399 9 7.88282 8.23436 8.48885 7.02229L9.21471 5.57058C9.38955 5.22089 9.74696 5 10.1379 5C10.3723 5 10.5997 5.07977 10.7827 5.22618L12.0417 6.23338C12.6367 6.70939 12.9342 6.9474 13.2371 7.17602C14.7731 8.33558 16.4287 9.32758 18.1757 10.1351C18.5201 10.2943 18.8703 10.4444 19.5707 10.7446L19.7426 10.8182C20.0628 10.9555 20.223 11.0241 20.3648 11.0989C21.5768 11.7375 22.3776 12.952 22.4872 14.3175C22.5 14.4773 22.5 14.6515 22.5 15Z" />
      <VPath color={color} d="M22.5 15C22.5 16.4142 22.5 17.1213 22.0607 17.5607C21.6213 18 20.9142 18 19.5 18H4.5C3.08579 18 2.37868 18 1.93934 17.5607C1.5 17.1213 1.5 16.4142 1.5 15" />
      <VPath color={color} d="M12 9.5L13.5 8M15 11L16.5 9.5" />
    </Vendored>
  );
}

// Hugeicons "socks"
function Socks({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M13.5 6V5C13.5 4.05719 13.5 3.58579 13.7929 3.29289C14.0858 3 14.5572 3 15.5 3H18.5C19.4428 3 19.9142 3 20.2071 3.29289C20.5 3.58579 20.5 4.05719 20.5 5V6H13.5Z" />
      <VPath color={color} d="M20.5 6V13.3395C20.5 14.4025 20.0769 15.4218 19.3241 16.1723L15.5161 19.9685C14.1398 21.3438 11.9085 21.3438 10.5322 19.9685C9.15593 18.5933 9.15594 16.3635 10.5322 14.9882L13.5 12V6" />
      <VPath color={color} d="M10.5 6H7.5V5C7.5 4.05719 7.5 3.58579 7.79289 3.29289C8.08579 3 8.55719 3 9.5 3H10.5" />
      <VPath color={color} d="M7.5 6V12L4.5322 14.9882C3.15594 16.3635 3.15593 18.5933 4.5322 19.9685C5.34165 20.7774 6.4469 21.1105 7.5 20.9679" />
      <VPath color={color} d="M11 14.5L16 19.5" />
      <VPath color={color} d="M5 14.5L7 16.5" />
      <VPath color={color} d="M20.5 12C18.8431 12 17.5 13.3431 17.5 15C17.5 15.7684 17.7889 16.4692 18.2639 17" />
    </Vendored>
  );
}

// Hugeicons "belt"
function Belt({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M16 8H22M16 16L22 16" />
      <VPath color={color} d="M6 16C6 16.9319 6 17.3978 6.15224 17.7654C6.35523 18.2554 6.74458 18.6448 7.23463 18.8478C7.60218 19 8.06812 19 9 19H9.33333C11.8256 19 13.0718 19 14 18.4641C14.6081 18.113 15.113 17.6081 15.4641 17C16 16.0718 16 14.8256 16 12.3333V11.6667C16 9.17436 16 7.9282 15.4641 7C15.113 6.39192 14.6081 5.88697 14 5.5359C13.0718 5 11.8256 5 9.33333 5H9C8.06812 5 7.60218 5 7.23463 5.15224C6.74458 5.35523 6.35523 5.74458 6.15224 6.23463C6 6.60218 6 7.06812 6 8" />
      <VPath color={color} d="M2 16H9C10.4142 16 11.1213 16 11.5607 15.5607C12 15.1213 12 14.4142 12 13V11C12 9.58579 12 8.87868 11.5607 8.43934C11.1213 8 10.4142 8 9 8H2" />
      <VPath color={color} d="M9 12H13.5" />
    </Vendored>
  );
}

// Hugeicons "watch-01"
function Watch({ color }: IllustrationProps) {
  return (
    <Vendored>
      <Circle cx={12} cy={12} r={7} stroke={color} strokeWidth={1.2} fill="none" />
      <VPath color={color} d="M16 6L15.7276 4.91043C15.3931 3.5724 15.2258 2.90339 14.7499 2.49004C14.6973 2.44433 14.6423 2.40141 14.5852 2.36145C14.0688 2 13.3792 2 12 2C10.6208 2 9.93119 2 9.41476 2.36145C9.35765 2.40141 9.30268 2.44433 9.25006 2.49004C8.77415 2.90339 8.6069 3.5724 8.27239 4.91043L8 6" />
      <VPath color={color} d="M8 18L8.27239 19.0896C8.6069 20.4276 8.77415 21.0966 9.25006 21.51C9.30268 21.5557 9.35765 21.5986 9.41476 21.6386C9.93119 22 10.6208 22 12 22C13.3792 22 14.0688 22 14.5852 21.6386C14.6423 21.5986 14.6973 21.5557 14.7499 21.51C15.2258 21.0966 15.3931 20.4276 15.7276 19.0896L16 18" />
      <VPath color={color} d="M12 10V12.005L13 13" />
    </Vendored>
  );
}

// Hugeicons "handbag" — generic `bag`
function Bag({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M8.16174 9H15.8383C17.3041 9 18.037 9 18.5705 9.38371C18.6503 9.44108 18.7257 9.50413 18.7962 9.57235C19.2675 10.0286 19.388 10.742 19.6289 12.1688C20.2809 16.029 20.6069 17.9591 19.6518 19.3001C19.5116 19.497 19.3536 19.681 19.1799 19.8499C17.9964 21 15.9976 21 12 21C8.00237 21 6.00355 21 4.82015 19.8499C4.64639 19.681 4.48842 19.497 4.34818 19.3001C3.39307 17.9591 3.71906 16.029 4.37106 12.1688C4.61204 10.742 4.73253 10.0286 5.20379 9.57235C5.27426 9.50413 5.34968 9.44108 5.42946 9.38371C5.963 9 6.69592 9 8.16174 9Z" />
      <VPath color={color} d="M5.5 9.5L6.40128 11.4828C7.17759 13.1907 7.56575 14.0446 8.30758 14.5223C9.04942 15 9.98744 15 11.8635 15H12.1365C14.0126 15 14.9506 15 15.6924 14.5223C16.4343 14.0446 16.8224 13.1907 17.5987 11.4828L18.5 9.5" />
      <VPath color={color} d="M8 9V7C8 4.79086 9.79086 3 12 3C14.2091 3 16 4.79086 16 7V9" />
    </Vendored>
  );
}

// Hugeicons "backpack-01"
function Backpack({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M5 12C5 8.13401 8.13401 5 12 5C15.866 5 19 8.13401 19 12V16.3333C19 17.8847 19 18.6604 18.7877 19.2858C18.388 20.4633 17.4633 21.388 16.2858 21.7877C15.6604 22 14.8847 22 13.3333 22H10.6667C9.11529 22 8.3396 22 7.71424 21.7877C6.53668 21.388 5.61201 20.4633 5.21228 19.2858C5 18.6604 5 17.8847 5 16.3333V12Z" />
      <VPath color={color} d="M5 17C6.64996 15.17 9.17273 14 12 14C14.8273 14 17.35 15.17 19 17" />
      <VPath color={color} d="M11 10H13" />
      <VPath color={color} d="M9 6V5C9 4.06812 9 3.60218 9.15224 3.23463C9.35523 2.74458 9.74458 2.35523 10.2346 2.15224C10.6022 2 11.0681 2 12 2C12.9319 2 13.3978 2 13.7654 2.15224C14.2554 2.35523 14.6448 2.74458 14.8478 3.23463C15 3.60218 15 4.06812 15 5V6" />
      <VPath color={color} d="M5 19H3.71429C2.76751 19 2 18.2325 2 17.2857L2 16C2 14.3431 3.34315 13 5 13" />
      <VPath color={color} d="M19 19H20.2857C21.2325 19 22 18.2325 22 17.2857L22 16C22 14.3431 20.6569 13 19 13" />
    </Vendored>
  );
}

// Hugeicons "briefcase-business"
function Briefcase({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M18.4816 6.50003C19.904 6.50002 20.6151 6.50002 21.1239 6.84569C21.3326 6.98746 21.5126 7.16742 21.6543 7.37609C22 7.8849 22 8.59649 22 10.0197C22 11.0504 22 11.5657 21.7863 11.99C21.6978 12.1659 21.5837 12.3278 21.4478 12.4704C21.1201 12.8143 20.6347 12.9876 19.6641 13.3343L15.6525 14.7669C15.327 14.8831 15.1643 14.9413 14.9949 14.9706C14.8255 14.9999 14.6527 14.9999 14.3072 14.9999H9.69282C9.34726 14.9999 9.17449 14.9999 9.00508 14.9706C8.83568 14.9413 8.67296 14.8831 8.34754 14.7669L4.33591 13.3343C3.36526 12.9876 2.87994 12.8143 2.55217 12.4704C2.4163 12.3278 2.30223 12.1659 2.21366 11.99C2 11.5657 2 11.0504 2 10.0197C2 8.59645 2 7.88484 2.34569 7.37603C2.48746 7.16737 2.66742 6.98741 2.87608 6.84565C3.3849 6.49997 4.09607 6.49998 5.51841 6.5L18.4816 6.50003Z" />
      <VPath color={color} d="M15.5 6C15.5 5.06812 15.5 4.60218 15.3478 4.23463C15.1448 3.74458 14.7554 3.35523 14.2654 3.15224C13.8978 3 13.4319 3 12.5 3H11.5C10.5681 3 10.1022 3 9.73463 3.15224C9.24458 3.35523 8.85523 3.74458 8.65224 4.23463C8.5 4.60218 8.5 5.06812 8.5 6" />
      <VPath color={color} d="M21 13V15C21 17.8284 21 19.2426 20.1213 20.1213C19.2426 21 17.8284 21 15 21H9C6.17157 21 4.75736 21 3.87868 20.1213C3 19.2426 3 17.8284 3 15V13" />
      <VPath color={color} d="M12 15V17" />
    </Vendored>
  );
}

// Hugeicons "hat"
function Hat({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M4.5 14L2.34718 15.7223C2.12774 15.8978 2 16.1636 2 16.4446C2 16.7864 2.18686 17.1029 2.49648 17.2477C4.78892 18.3202 8.19601 19 12 19C15.804 19 19.2111 18.3202 21.5035 17.2477C21.8131 17.1029 22 16.7864 22 16.4446C22 16.1636 21.8723 15.8978 21.6528 15.7223L19.5 14" />
      <VPath color={color} d="M12 15C15.0669 15 17.7898 14.6072 19.5 14L19.093 10.3374C18.811 7.79862 18.6699 6.52923 17.8156 5.76462C16.9614 5 15.6842 5 13.1297 5H10.8703C8.31585 5 7.03864 5 6.18436 5.76462C5.33009 6.52923 5.18904 7.79862 4.90695 10.3374L4.5 14C6.21023 14.6072 8.93312 15 12 15Z" />
    </Vendored>
  );
}

// Hugeicons "sunglasses"
function Sunglasses({ color }: IllustrationProps) {
  return (
    <Vendored>
      <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={1.2} fill="none" />
      <VPath color={color} d="M9 16C9.83563 16.6278 10.8744 16.9998 12 16.9998C13.1256 16.9998 14.1644 16.6278 15 16" />
      <VPath color={color} d="M11.5 9.5C9 8 6 7.99999 4 8C4 8 4 13 7 13C9.5 13 11.5 9.5 11.5 9.5Z" />
      <VPath color={color} d="M12.5 9.5C15 8 18 7.99999 20 8C20 8 20 13 17 13C14.5 13 12.5 9.5 12.5 9.5Z" />
    </Vendored>
  );
}

// Hugeicons "tie" — also used for bow ties (no dedicated bow-tie asset kept
// in this build; the standard necktie silhouette is the closer-category
// fallback for the shared "tie" taxonomy group).
function Tie({ color }: IllustrationProps) {
  return (
    <Vendored>
      <VPath color={color} d="M8.72123 5.60945C8.1621 4.61908 7.88253 4.1239 8.04661 3.67371C8.21068 3.22353 8.73892 3.0364 9.7954 2.66213L10.695 2.34346C11.3413 2.11449 11.6645 2 12 2C12.3355 2 12.6587 2.11449 13.305 2.34346L14.2046 2.66213C15.2611 3.0364 15.7893 3.22353 15.9534 3.67371C16.1175 4.1239 15.8379 4.61908 15.2788 5.60945L14.7626 6.52365C14.4979 6.99256 14.3655 7.22701 14.1339 7.41087C13.9022 7.59473 13.6875 7.65614 13.2581 7.77895C12.8467 7.89659 12.3777 8 12 8C11.6223 8 11.1533 7.89659 10.7419 7.77895C10.3125 7.65614 10.0978 7.59473 9.86612 7.41087C9.63445 7.22701 9.50209 6.99256 9.23735 6.52365L8.72123 5.60945Z" />
      <VPath color={color} d="M10.0793 8L8.42064 15.1438C8.06093 16.6931 7.88108 17.4677 8.08657 18.1961C8.09058 18.2103 8.09469 18.2245 8.09891 18.2386C8.31533 18.9638 8.88063 19.5172 10.0112 20.6238C10.9439 21.5368 11.4103 21.9933 11.9837 21.9999C11.9946 22 12.0054 22 12.0163 21.9999C12.5897 21.9933 13.0561 21.5368 13.9888 20.6238C15.1194 19.5172 15.6847 18.9638 15.9011 18.2386C15.9053 18.2245 15.9094 18.2103 15.9134 18.1961C16.1189 17.4677 15.9391 16.6931 15.5794 15.1438L13.9207 8" />
    </Vendored>
  );
}

const ILLUSTRATIONS: Record<GarmentIllustrationKey, (props: IllustrationProps) => React.ReactElement> = {
  suit: Suit,
  blazer: Blazer,
  vest: Vest,
  shirt: Shirt,
  polo: Tee,
  tee: Tee,
  knitwear: Knitwear,
  cardigan: Cardigan,
  hoodie: Hoodie,
  jacket: Jacket,
  coat: Coat,
  trousers: Trousers,
  denim: Denim,
  shorts: Shorts,
  sneakers: Sneakers,
  loafers: Loafers,
  boots: Boots,
  formal_shoes: FormalShoes,
  socks: Socks,
  belt: Belt,
  watch: Watch,
  bag: Bag,
  backpack: Backpack,
  briefcase: Briefcase,
  scarf: Scarf,
  hat: Hat,
  sunglasses: Sunglasses,
  tie: Tie,
  'pocket-square': PocketSquare,
  other: Other,
};

type Props = {
  category: GarmentIllustrationKey;
  color: string;
};

/**
 * A single locally bundled, deterministic line-art illustration for a
 * garment category — never AI-generated, never fetched. Fills whatever
 * size its parent container gives it (the caller controls the editorial
 * 55–75%-of-canvas proportion via that container, not a fixed pixel size
 * here — see GarmentTile).
 */
export function GarmentCategoryIllustration({ category, color }: Props) {
  const Illustration = ILLUSTRATIONS[category] ?? ILLUSTRATIONS.other;
  return <Illustration color={color} />;
}
