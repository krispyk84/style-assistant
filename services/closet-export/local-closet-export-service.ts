// Local-first closet ZIP export (R4-C). Pure file assembly from the
// on-device SQLite closet + fragrances — no network calls, no AI calls, no
// key at all. Exposes the same downloadArchive() shape as the API service,
// so app/(app)/useClosetExport.ts is unchanged: it writes the returned
// bytes to Paths.cache and hands them to expo-sharing.
//
// The archive itself is built by services/closet-export/closet-archive-builder.ts
// (fflate streaming Zip, one image at a time, level 0 stored). This file
// only wires the data sources and the byte reader into it.
//
// MEMORY — read before changing the return shape: downloadArchive() must
// return an ArrayBuffer, so the emitted ZIP chunks are accumulated and
// concatenated into one buffer at the end. Peak memory is ~1x the archive
// while streaming (one image in flight at a time) plus a brief ~2x
// transient during the final concat, when consumed chunks are nulled as
// they are copied so the collector can reclaim them progressively. That is
// still far cheaper than zipSync over the full byte set (~2x sustained:
// every source photo retained plus the output buffer), but it is NOT a
// zero-copy streaming-to-disk export — that needs the hook contract to
// change to accept a file URI instead of bytes (the builder already
// supports a FileHandle sink; only this file and useClosetExport.ts would
// change). Above LARGE_EXPORT_WARNING_BYTES of source photos a warning is
// logged; the export still completes. Needs a real large-closet run on
// Karim's iPhone before anyone claims the memory behaviour is safe.

import { File } from 'expo-file-system';

import { buildClosetArchive, LARGE_EXPORT_WARNING_BYTES } from '@/services/closet-export/closet-archive-builder';
import type { ClosetExportService } from '@/services/closet-export/closet-export-service';
import { closetService } from '@/services/closet';
import { fragrancesService } from '@/services/fragrances';
import { db } from '@/lib/db/client';
import { listWardrobes, getWardrobeMemberIds } from '@/lib/wardrobes/wardrobe-service';
import type { ClosetExportWardrobeInput } from '@/domain/closet/closet-export-format';
import type { ApiResponse } from '@/types/api';

/** Reads one local image file's bytes. Null when the file is gone or unreadable — the row still exports (see the builder). */
async function readLocalImageBytes(uri: string): Promise<Uint8Array | null> {
  try {
    const file = new File(uri);
    if (!file.exists) return null;
    const bytes = await file.bytes();
    return bytes.length > 0 ? bytes : null;
  } catch {
    return null;
  }
}

export const localFirstClosetExportService: ClosetExportService = {
  async downloadArchive(): Promise<ApiResponse<ArrayBuffer>> {
    try {
      const [closetResponse, fragrancesResponse] = await Promise.all([
        closetService.getItems(),
        fragrancesService.listUserFragrances(),
      ]);
      if (!closetResponse.success || !closetResponse.data) {
        return {
          success: false,
          data: null,
          error: { code: 'EXPORT_FAILED', message: closetResponse.error?.message ?? 'Could not load your closet.' },
        };
      }
      if (!fragrancesResponse.success || !fragrancesResponse.data) {
        return {
          success: false,
          data: null,
          error: { code: 'EXPORT_FAILED', message: fragrancesResponse.error?.message ?? 'Could not load your fragrances.' },
        };
      }

      // Wardrobes are export-only (C01): recorded in the manifest +
      // wardrobes.csv. There is no restore/import path anywhere — this
      // archive is a record of the closet, not a backup. A wardrobe load
      // failure must not fail the whole export; export without them.
      let wardrobes: ClosetExportWardrobeInput[] = [];
      try {
        const listed = await listWardrobes(db);
        wardrobes = await Promise.all(
          listed.map(async (w) => ({
            id: w.id,
            name: w.name,
            description: w.description,
            createdAt: w.createdAt,
            memberItemIds: [...(await getWardrobeMemberIds(w.id, db))],
          })),
        );
      } catch (error) {
        console.warn('[closet-export] could not load wardrobes for export; continuing without them.', error);
      }

      const chunks: Uint8Array[] = [];
      let totalLength = 0;
      const result = await buildClosetArchive({
        garments: closetResponse.data.items,
        fragrances: fragrancesResponse.data.fragrances,
        wardrobes,
        readImageBytes: readLocalImageBytes,
        onChunk: (chunk) => {
          chunks.push(chunk);
          totalLength += chunk.length;
        },
      });

      if (result.sizeWarning) {
        console.warn(
          `[closet-export] large archive: ${result.totalSourceBytes} bytes of source photos ` +
            `(>${LARGE_EXPORT_WARNING_BYTES}), ${result.garmentCount} garments + ${result.fragranceCount} fragrances. ` +
            'Export completed, but memory behaviour on older iPhones is unverified — see local-closet-export-service.ts.',
        );
      }
      if (result.skippedImageCount > 0) {
        console.warn(`[closet-export] ${result.skippedImageCount} image(s) missing on disk; rows exported without them.`);
      }

      // Concatenate the emitted chunks into the single ArrayBuffer the hook
      // contract requires. Consumed chunks are nulled as they are copied so
      // the collector can reclaim them progressively instead of holding the
      // whole chunk array alive for the entire copy.
      const archive = new Uint8Array(totalLength);
      let offset = 0;
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        archive.set(chunk, offset);
        offset += chunk.length;
        chunks[i] = new Uint8Array(0);
      }
      return { success: true, data: archive.buffer as ArrayBuffer, error: null };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'EXPORT_FAILED', message: error instanceof Error ? error.message : 'Could not export your closet.' },
      };
    }
  },
};
