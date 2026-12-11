import { describe, expect, it, vi, beforeEach } from 'vitest';

import { generateClosetItemSketchLocally } from '../closet-sketch-service';

// ── What this file is ───────────────────────────────────────────────────────
//
// A real, reported bug: a silver/grey Rimowa cabin case was rendered as
// deep green. Root cause — closet-sketch-service.ts's isAccessory branch
// (bags, watches, belts, hats, jewelry, scarves) ran NO vision analysis at
// all: it sent the sketch model the literal string "as shown" for color,
// with nothing extracted from the actual photo and no mustPreserve
// constraints. With no real color instruction to override it, the image
// model fell back to its own training-data association for a recognizable
// branded product. This file pins that the accessory branch now runs a
// real vision call (mirroring footwear/garment) and that the extracted
// color actually reaches the final image prompt.

const createStructuredResponseMock = vi.hoisted(() => vi.fn());
const generateImageMock = vi.hoisted(() => vi.fn());
const resolveModelConfigMock = vi.hoisted(() => vi.fn());
const saveImageBase64Mock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/ai/openai-client', () => ({
  openAiClient: {
    createStructuredResponse: createStructuredResponseMock,
    generateImage: generateImageMock,
  },
}));

vi.mock('@/lib/ai/model-config', () => ({
  resolveModelConfig: resolveModelConfigMock,
}));

vi.mock('@/lib/images/local-image-store', () => ({
  saveImageBase64: saveImageBase64Mock,
}));

// closet-sketch-service.ts imports localImageToDataUrl from this sibling
// module solely for the paired-item style-ref path (unused by the tests
// below); it in turn imports expo-file-system, which Rolldown can't parse
// under vitest — stub it out rather than pull that in.
vi.mock('@/lib/closet-ai/closet-ai-service', () => ({
  localImageToDataUrl: vi.fn(),
}));

beforeEach(() => {
  createStructuredResponseMock.mockReset();
  generateImageMock.mockReset();
  resolveModelConfigMock.mockReset();
  saveImageBase64Mock.mockReset();

  resolveModelConfigMock.mockResolvedValue({
    garmentSketchModel: 'gpt-image-2.6-flare',
    garmentSketchQuality: 'medium',
    imageModelFallbacks: [],
  });
  generateImageMock.mockResolvedValue({ base64: 'abc', mimeType: 'image/jpeg' });
  saveImageBase64Mock.mockResolvedValue({
    imagePath: 'closet-item-sketch/item-1-123.jpg',
    thumbnailPath: 'closet-item-sketch/item-1-123.thumb.jpg',
    mimeType: 'image/jpeg',
  });
});

describe('generateClosetItemSketchLocally — accessory branch runs real vision analysis', () => {
  it('calls createStructuredResponse for a bag, and never sends the literal "as shown" color', async () => {
    createStructuredResponseMock.mockResolvedValue({
      type: 'hard-shell cabin suitcase',
      color: 'brushed silver-grey aluminum',
      material: 'polished aluminum alloy',
      silhouette: 'boxy rectangular case with rounded corners',
      details: 'telescoping handle, dual locking latches, four spinner wheels',
      constructionDetails: 'ridged aluminum paneling with visible seam at mid-height',
      standoutFeatures: 'signature grooved aluminum shell',
      stylingNotes: 'refined, utilitarian, premium travel',
      mustPreserve: ['brushed silver-grey metallic color, not a painted color variant'],
    });

    await generateClosetItemSketchLocally('item-1', 'data:image/jpeg;base64,xyz', {
      category: 'Bag',
      title: 'Classic Cabin Luggage',
    });

    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
    expect(generateImageMock).toHaveBeenCalledTimes(1);

    const prompt = generateImageMock.mock.calls[0][0].prompt as string;
    expect(prompt).toContain('brushed silver-grey aluminum');
    expect(prompt).not.toContain('as shown');
  });

  it('threads the extracted mustPreserve color constraint into the final prompt', async () => {
    createStructuredResponseMock.mockResolvedValue({
      type: 'structured top-handle tote',
      color: 'deep forest green pebbled leather',
      material: 'pebbled calfskin leather',
      silhouette: 'boxy structured silhouette with flat base',
      details: 'gold-tone hardware, dual top handles',
      constructionDetails: 'corner reinforcement, zip-top closure',
      standoutFeatures: 'signature gold-tone turn-lock',
      stylingNotes: 'refined, structured, luxury',
      mustPreserve: ['deep forest green color, not the brand\'s more common black variant'],
    });

    await generateClosetItemSketchLocally('item-2', 'data:image/jpeg;base64,xyz', {
      category: 'Bag',
      title: 'Structured tote',
    });

    const prompt = generateImageMock.mock.calls[0][0].prompt as string;
    expect(prompt).toContain('deep forest green color, not the brand\'s more common black variant');
  });
});

// F7: a real, reported bug — a Zegna espadrille's distinctive woven/
// crossed-strap vamp pattern was described imprecisely in text alone and
// lost in the rendered sketch. Footwear now attaches the item's own
// uploaded photo as a style-reference image (mirroring the paired-item
// sketch's existing mechanism) — this pins that the reference image is
// actually threaded through to the generateImage call and the prompt,
// scoped to footwear only (added cost; other categories stay unchanged).
describe('generateClosetItemSketchLocally — footwear attaches a real reference image (F7)', () => {
  const imageDataUrl = 'data:image/jpeg;base64,shoe-photo-bytes';

  function mockFootwearResponse() {
    createStructuredResponseMock.mockResolvedValue({
      type: 'espadrille',
      color: 'off-white',
      colorDetails: 'cream canvas upper, natural jute sole',
      primaryMaterial: 'linen-blend canvas',
      secondaryMaterials: 'jute rope sole',
      toeShape: 'rounded',
      silhouetteProfile: 'low-profile slip-on',
      vampConstruction: 'woven/crossed straps lattice across the vamp',
      fasteningSystem: 'no fastening (slip-on)',
      soleProfile: 'braided jute midsole, flat profile',
      heelType: 'flat',
      upperPaneling: 'single woven panel',
      stitchingDetails: 'tone-on-tone edge stitching',
      hardwareDetails: 'none',
      distinctiveFeatures: 'woven crossed-strap vamp lattice',
      brandLanguage: 'luxury resort casual',
      stylingNotes: 'relaxed, warm-weather, refined',
      mustPreserve: ['woven crossed-strap vamp pattern'],
    });
  }

  it('attaches the item\'s own photo as styleRefImageUrls and tells the model it is ground truth', async () => {
    mockFootwearResponse();

    await generateClosetItemSketchLocally('item-shoe', imageDataUrl, { category: 'Shoes', title: 'Triple Stitch Linen-Blend Espadrilles' });

    const generateImageArgs = generateImageMock.mock.calls[0][0];
    expect(generateImageArgs.styleRefImageUrls).toEqual([imageDataUrl]);
    expect(generateImageArgs.prompt as string).toContain('REFERENCE IMAGE — GROUND TRUTH');
  });

  it('does not attach a reference image for a non-footwear category (garment)', async () => {
    createStructuredResponseMock.mockResolvedValue({
      type: 'crewneck sweater',
      color: 'navy',
      material: 'merino wool',
      silhouette: 'regular fit',
      details: 'ribbed cuffs and hem',
      constructionDetails: 'fully fashioned knit',
      standoutFeatures: 'none',
      stylingNotes: 'classic, versatile',
      mustPreserve: [],
    });

    await generateClosetItemSketchLocally('item-sweater', imageDataUrl, { category: 'Knitwear', title: 'Navy crewneck sweater' });

    const generateImageArgs = generateImageMock.mock.calls[0][0];
    expect(generateImageArgs.styleRefImageUrls).toBeUndefined();
    expect(generateImageArgs.prompt as string).not.toContain('REFERENCE IMAGE');
  });
});
