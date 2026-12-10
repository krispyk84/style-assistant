import { prisma } from '../../db/prisma.js';
import type { TrendSketchInput } from '../../ai/prompts/trend-sketch.prompts.js';
// Relocated to domain/seasonal/trend-key.ts during the local-first migration
// (Phase 1) -- it's a pure one-line function that had no real reason to
// live on this Prisma-backed repository object; re-exported as
// trendSketchRepository.normalizeTrendKey below so every existing caller is
// unaffected.
import { normalizeTrendKey } from '@vesture/domain/seasonal/trend-key.js';

export const trendSketchRepository = {
  normalizeTrendKey,

  async findByKey(fashionGender: string, trendName: string) {
    return prisma.trendSketch.findUnique({
      where: { fashionGender_trendNameKey: { fashionGender, trendNameKey: normalizeTrendKey(trendName) } },
    });
  },

  async createPending(fashionGender: string, trend: TrendSketchInput) {
    return prisma.trendSketch.create({
      data: {
        fashionGender,
        trendNameKey: normalizeTrendKey(trend.name),
        trendName: trend.name,
        formality: trend.formality,
        trendData: {
          summary: trend.summary,
          garmentCategories: trend.garmentCategories,
          silhouettes: trend.silhouettes,
          colours: trend.colours,
          materialsOrTextures: trend.materialsOrTextures,
          footwear: trend.footwear,
          accessories: trend.accessories,
        },
      },
    });
  },

  /** Called each time a freshly generated profile still contains this trend name — keeps it alive across season boundaries. */
  async touchLastSeen(id: string) {
    return prisma.trendSketch.update({ where: { id }, data: { lastSeenAt: new Date() } });
  },

  async updateSketch(
    id: string,
    data: {
      status: string;
      sketchStorageKey?: string | null;
      sketchMimeType?: string | null;
      sketchImageData?: Buffer | null;
      errorCode?: string | null;
      errorMessage?: string | null;
    },
  ) {
    return prisma.trendSketch.update({ where: { id }, data });
  },

  /**
   * Rows stuck pending or failed for longer than the given cutoff — covers
   * generation orphaned by a server restart (in-flight work only ever lived
   * in memory) as well as genuine failures, so both get retried.
   */
  async findStuck(olderThan: Date) {
    return prisma.trendSketch.findMany({
      where: { status: { in: ['pending', 'failed'] }, firstGeneratedAt: { lt: olderThan } },
    });
  },

  /**
   * Rows not seen in the current top-20 for longer than the given cutoff —
   * touchLastSeen() refreshes lastSeenAt every time a freshly generated
   * profile still contains this trend, so a row this old has genuinely
   * fallen out of rotation across at least one full season cycle, not just
   * been deprioritized within the current one.
   */
  async deleteStale(olderThan: Date) {
    const result = await prisma.trendSketch.deleteMany({ where: { lastSeenAt: { lt: olderThan } } });
    return result.count;
  },
};
