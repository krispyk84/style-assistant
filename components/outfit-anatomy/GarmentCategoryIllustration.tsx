import Svg, { Circle, G, Path } from 'react-native-svg';

import type { GarmentIllustrationKey } from '@/lib/garment-illustration';

// ── Monochromatic garment-category illustrations ─────────────────────────────
//
// DESIGN.md's "The Anatomy of a Look" → "Closet-first garment imagery"
// section. Locally bundled, hand-authored SVG line art — one per garment
// group in lib/garment-illustration.ts's GARMENT_ILLUSTRATION_KEYS. Used
// only as the fallback a `GarmentTile` renders in place of a real photo —
// never generated at runtime, never fetched over the network, no AI
// involved. Fine, consistent stroke weight throughout; no fill, no
// gradients, no color beyond the single ink tone the caller passes in
// (secondary/accent linework uses the same tone at reduced opacity, never a
// second hue), per the Swiss Editorial "monochromatic, restrained" rule.

type IllustrationProps = {
  color: string;
};

const STROKE = 3;
const ACCENT_STROKE = 1.8;
const ACCENT_OPACITY = 0.45;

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

// ── Tailoring ─────────────────────────────────────────────────────────────────

function Suit({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M35 20 L20 32 L26 40 L32 30 L32 82 L68 82 L68 30 L74 40 L80 32 L65 20 L58 26 Q50 32 42 26 Z" />
      <Accent color={color} d="M50 32 L50 70 M42 44 L42 56 M58 44 L58 56" />
    </>
  );
}

function Blazer({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M37 20 L22 31 L28 39 L34 30 L34 78 L66 78 L66 30 L72 39 L78 31 L63 20 L56 25 Q50 30 44 25 Z" />
      <Accent color={color} d="M44 32 L40 60 M56 32 L60 60 M46 66 L46 70 M54 66 L54 70" />
    </>
  );
}

function Vest({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M38 22 L32 30 L32 78 L68 78 L68 30 L62 22 L56 26 Q50 32 44 26 Z" />
      <Accent color={color} d="M50 34 L50 74 M44 30 L37 24 M56 30 L63 24" />
    </>
  );
}

// ── Tops ──────────────────────────────────────────────────────────────────────

function Shirt({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M40 18 L22 28 L28 38 L34 32 L34 80 L66 80 L66 32 L72 38 L78 28 L60 18 L54 24 Q50 29 46 24 Z" />
      <Accent color={color} d="M50 29 L50 76 M30 36 L30 50 M70 36 L70 50" />
    </>
  );
}

function Polo({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M39 20 L24 30 L29 42 L34 36 L34 78 L66 78 L66 36 L71 42 L76 30 L61 20 L54 25 Q50 29 46 25 Z" />
      <Accent color={color} d="M50 29 L50 44 M46 29 L46 40 L54 40 L54 29" />
    </>
  );
}

function Tee({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M38 22 L23 32 L30 44 L35 38 L35 78 L65 78 L65 38 L70 44 L77 32 L62 22 L55 26 Q50 31 45 26 Z" />
      <Accent color={color} d="M45 26 Q50 33 55 26" />
    </>
  );
}

function Knitwear({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M37 24 L22 34 L28 45 L34 39 L34 78 L66 78 L66 39 L72 45 L78 34 L63 24 L54 28 Q50 32 46 28 Z" />
      <Accent color={color} d="M34 74 L38 74 M42 76 L46 76 M54 76 L58 76 M62 74 L66 74 M38 39 L42 39 M58 39 L62 39" />
    </>
  );
}

function Cardigan({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M37 24 L22 34 L28 45 L34 39 L34 78 L50 78 L50 28 L50 78 L66 78 L66 39 L72 45 L78 34 L63 24 L55 28" />
      <Accent color={color} d="M50 30 L50 76 M44 34 L46 76 M56 34 L54 76" />
    </>
  );
}

function Hoodie({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M50 16 Q38 16 36 28 L22 36 L28 47 L34 41 L34 80 L66 80 L66 41 L72 47 L78 36 L64 28 Q62 16 50 16 Z" />
      <Accent color={color} d="M46 24 L46 30 M54 24 L54 30 M41 55 Q50 50 59 55 L59 68 L41 68 Z" />
    </>
  );
}

// ── Outerwear ─────────────────────────────────────────────────────────────────

function Jacket({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M38 20 L23 31 L29 41 L34 34 L34 80 L66 80 L66 34 L71 41 L77 31 L62 20 L54 24 L54 30 L46 30 L46 24 Z" />
      <Accent color={color} d="M50 30 L50 78" />
    </>
  );
}

function Coat({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M37 16 L20 28 L26 38 L33 31 L33 88 L45 88 L45 50 L55 50 L55 88 L67 88 L67 31 L74 38 L80 28 L63 16 L55 22 Q50 27 45 22 Z" />
      <Accent color={color} d="M42 34 L38 70 M58 34 L62 70" />
    </>
  );
}

// ── Bottoms ───────────────────────────────────────────────────────────────────

function Trousers({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M30 18 L70 18 L72 86 L58 86 L52 40 L48 40 L42 86 L28 86 Z" />
      <Accent color={color} d="M50 22 L50 38 M38 22 L35 50 M62 22 L65 50" />
    </>
  );
}

function Denim({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M30 18 L70 18 L72 86 L58 86 L52 40 L48 40 L42 86 L28 86 Z" />
      <Accent color={color} d="M35 24 Q40 30 38 38 M65 24 Q60 30 62 38 M50 22 L50 38" />
    </>
  );
}

function Shorts({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M30 18 L70 18 L71 56 L58 56 L54 40 L46 40 L42 56 L29 56 Z" />
      <Accent color={color} d="M50 22 L50 38" />
    </>
  );
}

// ── Footwear ──────────────────────────────────────────────────────────────────

function Sneakers({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M16 64 Q16 50 32 48 L60 48 Q72 48 80 58 L84 64 L84 70 L16 70 Z" />
      <Accent color={color} d="M34 50 L46 62 M42 49 L52 62 M50 48 L60 62 M16 70 L84 70" />
    </>
  );
}

function Loafers({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M16 64 Q18 52 34 50 L58 50 Q72 50 80 60 L84 65 L84 70 L16 70 Z" />
      <Accent color={color} d="M38 54 Q46 58 38 64 M44 58 L52 58 L52 62 L44 62 Z" />
    </>
  );
}

function Boots({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M34 20 L58 20 L58 48 Q74 48 80 58 L84 64 L84 70 L16 70 L16 54 Q16 50 24 48 L34 48 Z" />
      <Accent color={color} d="M34 28 L58 28 M34 36 L58 36 M46 48 L52 62" />
    </>
  );
}

function FormalShoes({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M16 65 Q17 54 30 50 Q38 44 48 50 L62 50 Q74 50 81 60 L84 65 L84 70 L16 70 Z" />
      <Accent color={color} d="M30 50 Q36 56 30 62 M38 52 L44 62 M46 52 L50 62" />
    </>
  );
}

function Socks({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M40 14 L62 14 L62 56 Q62 64 70 66 L82 70 L82 78 L58 78 Q46 78 46 66 L40 66 Z" />
      <Accent color={color} d="M40 22 L62 22 M40 30 L62 30" />
    </>
  );
}

// ── Accessories ───────────────────────────────────────────────────────────────

function Belt({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M12 46 L40 46 L40 38 L60 38 L60 46 L88 46 L88 54 L12 54 Z" />
      <Accent color={color} d="M44 42 L56 42 L56 50 L44 50 Z M20 50 L20 50.1 M80 50 L80 50.1" />
    </>
  );
}

function Watch({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M50 14 L50 24 M50 76 L50 86" />
      <Circle cx={50} cy={50} r={20} stroke={color} strokeWidth={STROKE} fill="none" />
      <Accent color={color} d="M50 34 L50 50 L60 50" />
    </>
  );
}

function Bag({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M20 42 L80 42 L80 82 L20 82 Z M36 42 Q36 26 50 26 Q64 26 64 42" />
      <Accent color={color} d="M20 58 L80 58 M46 58 L46 66 L54 66 L54 58" />
    </>
  );
}

function Scarf({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M14 30 Q50 20 86 30 Q60 34 56 44 Q66 50 60 60 Q40 56 40 44 Q36 34 14 30 Z" />
      <Accent color={color} d="M50 24 Q52 36 48 44" />
    </>
  );
}

function Hat({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M14 62 Q50 70 86 62 L86 66 Q50 75 14 66 Z" />
      <Accent color={color} d="M28 62 Q32 36 50 34 Q68 36 72 62" />
    </>
  );
}

function Sunglasses({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M14 42 L24 40 Q30 40 32 46 L34 50 Q36 44 50 44 Q64 44 66 50 L68 46 Q70 40 76 40 L86 42 M30 52 Q30 62 42 62 Q50 62 50 52 M50 52 Q50 62 58 62 Q70 62 70 52" />
    </>
  );
}

function Tie({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M44 18 L56 18 L52 28 L62 80 L50 90 L38 80 L48 28 Z" />
    </>
  );
}

function PocketSquare({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M22 24 L78 24 L78 76 L22 76 Z M22 24 L56 50 L78 44" />
    </>
  );
}

function Other({ color }: IllustrationProps) {
  return (
    <>
      <Primary color={color} d="M50 16 Q54 16 54 22 L50 26 L46 22 Q46 16 50 16 Z M50 26 L18 46 L26 54 L50 42 L74 54 L82 46 Z" />
    </>
  );
}

const ILLUSTRATIONS: Record<GarmentIllustrationKey, (props: IllustrationProps) => React.ReactElement> = {
  suit: Suit,
  blazer: Blazer,
  vest: Vest,
  shirt: Shirt,
  polo: Polo,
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
  size?: number;
};

/** A single locally bundled, deterministic line-art illustration for a garment category — never AI-generated, never fetched. */
export function GarmentCategoryIllustration({ category, color, size = 56 }: Props) {
  const Illustration = ILLUSTRATIONS[category] ?? ILLUSTRATIONS.other;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Illustration color={color} />
    </Svg>
  );
}
