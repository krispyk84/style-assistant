import sharp from 'sharp';

import { logger } from '../config/logger.js';

// ── Edge-clipping heuristic ───────────────────────────────────────────────────
//
// A practical, bounded safeguard for the single-item/paired-item sketch
// prompts' own composition rule (domain/ai-prompts/closet-item-sketch.prompts.ts,
// closet-item-pair-sketch.prompts.ts): "no part of the item may touch or
// cross the frame edge." Image models don't always honor that instruction
// (see the reported briefcase example — handles/sides cut off despite the
// prompt already saying not to). This is NOT subject detection or a bounding
// box in any precise sense — it's a cheap, explainable proxy: the studio
// backdrop is itself near-white/light-grey by the same prompt's own
// requirement, so if a THIN BAND along any one edge of the image is mostly
// NOT that backdrop color, the subject (or a strap/handle/sole) is very
// likely touching or crossing that edge. Reliable detection of "is this
// specific image clipped" in general is a much harder, open-ended vision
// problem — this instead targets exactly the one failure mode the prompt
// itself defines as a hard composition failure, which is enough to
// materially reduce clipped results without needing real object detection.
//
// `sharp` is a native Node addon (already an unused dependency here) and
// does not run on-device in the Expo app — this check only exists on the
// backend's job+poll generation path (closet-sketch.service.ts,
// closet.service.ts's pair-sketch flow), not the local-first/BYOK
// on-device path (lib/closet-ai/closet-sketch-service.ts), which has no
// equivalent raw-pixel-sampling capability available to it. See
// docs/design-migration-tracker.md for this gap, tracked rather than
// silently left unmentioned.

export type EdgeClippingResult = {
  /** True once any edge's non-backdrop coverage crosses EDGE_CLIP_COVERAGE_THRESHOLD. */
  clipped: boolean;
  edgeCoverage: { top: number; bottom: number; left: number; right: number };
  maxEdgeCoverage: number;
};

// Downscaling first keeps this a few milliseconds of work regardless of the
// source image's real resolution — composition-level detection doesn't need
// full-resolution pixels, only a coarse read of each edge band.
const SAMPLE_DIMENSION = 256;
// Corner patch size (fraction of the shorter sampled dimension) used to
// establish the backdrop reference color — the prompt guarantees margin on
// every side, so corners are the least likely place that guarantee is ever
// violated, even when the subject nearly fills the rest of the frame.
const CORNER_PATCH_FRACTION = 0.05;
// Edge band thickness (fraction of the shorter sampled dimension) sampled
// along each of the four sides.
const EDGE_BAND_FRACTION = 0.025;
// Per-channel-weighted Euclidean color distance from the backdrop reference
// before a pixel counts as "subject, not backdrop." The studio backdrop is
// near-white/light-grey with soft shadow gradients — this threshold is
// loose enough to ignore that natural shading while still catching a real
// garment/leather/hardware color.
const COLOR_DISTANCE_THRESHOLD = 34;
// Fraction of an edge band's pixels that must read as "subject" before that
// edge is considered touched/crossed. A handful of stray pixels (shadow,
// compression noise) shouldn't trip this; a real cropped handle or panel
// edge produces a far higher, sustained fraction than this.
const EDGE_CLIP_COVERAGE_THRESHOLD = 0.12;

function colorDistance(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

/**
 * Runs the edge-clipping heuristic against a generated sketch's raw image
 * bytes. Never throws — a failure to analyze the image (corrupt buffer,
 * unsupported format) is logged and treated as "couldn't check," not as a
 * detected failure, so this can never block a generation that would
 * otherwise have succeeded.
 */
export async function detectEdgeClipping(imageBuffer: Buffer): Promise<EdgeClippingResult | null> {
  try {
    const { data, info } = await sharp(imageBuffer)
      .resize(SAMPLE_DIMENSION, SAMPLE_DIMENSION, { fit: 'inside' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width, height, channels } = info;
    if (width < 16 || height < 16) return null;

    const getPixel = (x: number, y: number): [number, number, number] => {
      const idx = (y * width + x) * channels;
      return [data[idx] ?? 0, data[idx + 1] ?? 0, data[idx + 2] ?? 0];
    };

    const shorterDimension = Math.min(width, height);
    const patch = Math.max(2, Math.round(shorterDimension * CORNER_PATCH_FRACTION));
    const corners: Array<[number, number]> = [
      [0, 0],
      [width - patch, 0],
      [0, height - patch],
      [width - patch, height - patch],
    ];

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    for (const [cx, cy] of corners) {
      for (let dy = 0; dy < patch; dy++) {
        for (let dx = 0; dx < patch; dx++) {
          const [r, g, b] = getPixel(cx + dx, cy + dy);
          rSum += r;
          gSum += g;
          bSum += b;
          count++;
        }
      }
    }
    const backdrop: [number, number, number] = [rSum / count, gSum / count, bSum / count];

    const bandThickness = Math.max(1, Math.round(shorterDimension * EDGE_BAND_FRACTION));

    function bandCoverage(pixels: Array<[number, number]>): number {
      if (!pixels.length) return 0;
      let subjectCount = 0;
      for (const [x, y] of pixels) {
        if (colorDistance(getPixel(x, y), backdrop) > COLOR_DISTANCE_THRESHOLD) subjectCount++;
      }
      return subjectCount / pixels.length;
    }

    const topPixels: Array<[number, number]> = [];
    const bottomPixels: Array<[number, number]> = [];
    for (let x = 0; x < width; x++) {
      for (let t = 0; t < bandThickness; t++) {
        topPixels.push([x, t]);
        bottomPixels.push([x, height - 1 - t]);
      }
    }
    const leftPixels: Array<[number, number]> = [];
    const rightPixels: Array<[number, number]> = [];
    for (let y = 0; y < height; y++) {
      for (let t = 0; t < bandThickness; t++) {
        leftPixels.push([t, y]);
        rightPixels.push([width - 1 - t, y]);
      }
    }

    const edgeCoverage = {
      top: bandCoverage(topPixels),
      bottom: bandCoverage(bottomPixels),
      left: bandCoverage(leftPixels),
      right: bandCoverage(rightPixels),
    };
    const maxEdgeCoverage = Math.max(edgeCoverage.top, edgeCoverage.bottom, edgeCoverage.left, edgeCoverage.right);

    return {
      clipped: maxEdgeCoverage > EDGE_CLIP_COVERAGE_THRESHOLD,
      edgeCoverage,
      maxEdgeCoverage,
    };
  } catch (error) {
    logger.warn({ error }, 'Edge-clipping heuristic failed to analyze the generated image — skipping (non-fatal)');
    return null;
  }
}

/** Appended to a sketch prompt for exactly one bounded retry after `detectEdgeClipping` flags the first render — see closet-sketch.service.ts / closet.service.ts's pair-sketch flow. */
export const EDGE_CLIPPING_CORRECTIVE_INSTRUCTION =
  'CRITICAL RE-RENDER NOTE: the previous attempt at this exact prompt rendered part of the item touching or crossing the frame edge, cropping it. This is a hard composition failure, not a stylistic choice. Pull the camera back and scale the item down so the ENTIRE item — every edge, corner, handle, strap, sole, sleeve, and extremity — sits comfortably inside the frame with a clearly visible margin of backdrop on all four sides. Do not repeat the tight crop; complete visibility of the whole item takes priority over a dramatic or tightly-framed composition.';
