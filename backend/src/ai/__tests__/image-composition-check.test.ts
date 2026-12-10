import { describe, expect, it } from 'vitest';
import sharp from 'sharp';

import { detectEdgeClipping } from '../image-composition-check.js';

// ── Synthetic test fixtures ──────────────────────────────────────────────────
//
// Real OpenAI-generated sketches aren't available in a test run — these
// fixtures instead exercise the exact geometric cases the heuristic is
// designed to distinguish: a near-white backdrop with a colored "subject"
// rectangle placed either safely inside the frame (not clipped) or
// extending to/past an edge (clipped), matching the studio-backdrop +
// centered-subject composition domain/ai-prompts/closet-item-sketch.prompts.ts
// requires of every real generation.

const BACKDROP = { r: 247, g: 246, b: 244 };
const SUBJECT = { r: 90, g: 55, b: 30 }; // a saturated brown, standing in for leather/fabric

async function buildFixture(subjectRect: { left: number; top: number; width: number; height: number }): Promise<Buffer> {
  const canvasSize = 512;
  return sharp({
    create: {
      width: canvasSize,
      height: canvasSize,
      channels: 3,
      background: BACKDROP,
    },
  })
    .composite([
      {
        input: await sharp({
          create: { width: subjectRect.width, height: subjectRect.height, channels: 3, background: SUBJECT },
        })
          .png()
          .toBuffer(),
        left: subjectRect.left,
        top: subjectRect.top,
      },
    ])
    .jpeg()
    .toBuffer();
}

describe('detectEdgeClipping', () => {
  it('does not flag a subject comfortably centered with margin on every side', async () => {
    const buffer = await buildFixture({ left: 128, top: 128, width: 256, height: 256 });
    const result = await detectEdgeClipping(buffer);
    expect(result).not.toBeNull();
    expect(result!.clipped).toBe(false);
  });

  it('flags a subject that touches the left and right edges', async () => {
    const buffer = await buildFixture({ left: 0, top: 100, width: 512, height: 320 });
    const result = await detectEdgeClipping(buffer);
    expect(result).not.toBeNull();
    expect(result!.clipped).toBe(true);
    expect(result!.edgeCoverage.left).toBeGreaterThan(0.55);
    expect(result!.edgeCoverage.right).toBeGreaterThan(0.55);
  });

  it('flags a subject that touches only the top edge (e.g. a cropped collar)', async () => {
    const buffer = await buildFixture({ left: 100, top: 0, width: 320, height: 200 });
    const result = await detectEdgeClipping(buffer);
    expect(result).not.toBeNull();
    expect(result!.clipped).toBe(true);
    expect(result!.edgeCoverage.top).toBeGreaterThan(0.55);
    expect(result!.edgeCoverage.bottom).toBeLessThan(0.1);
  });

  it('returns null rather than throwing for an unusable buffer', async () => {
    const result = await detectEdgeClipping(Buffer.from('not an image'));
    expect(result).toBeNull();
  });
});
