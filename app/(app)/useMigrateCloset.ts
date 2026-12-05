// One-time "Import Closet from Cloud" action (Phase 4 of the local-first
// migration, docs/architecture/local-first-migration-assessment.md) --
// the real invocation migrate-closet-items.ts's own header comment said
// could only happen against a real device and a real account. Fetches
// the user's existing closet items from the still-live backend (the
// local-first app's own service layer now reads/writes SQLite exclusively,
// so this deliberately calls the backend API directly, bypassing that
// resolution) and migrates them into the local DB + local image store.
//
// Idempotent (migrateClosetItems' own guarantee) -- safe to re-run if
// interrupted or to recover a partial failure; an item already present
// locally is left untouched, never re-downloaded or overwritten.

import { useState } from 'react';
import { createApiClient } from '@/lib/api/api-client';
import { db } from '@/lib/db/client';
import { saveImage } from '@/lib/images/local-image-store';
import { migrateClosetItems, type DownloadImage, type SaveImage } from '@/lib/migration/migrate-closet-items';
import type { GetClosetItemsResponse } from '@/types/api';

const downloadImage: DownloadImage = async (url) => {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const arrayBuffer = await response.arrayBuffer();
    const mimeType = response.headers.get('content-type') ?? 'image/jpeg';
    return { bytes: new Uint8Array(arrayBuffer), mimeType };
  } catch {
    return null;
  }
};

const saveImageDep: SaveImage = async (category, id, bytes, mimeType) => {
  const saved = await saveImage(category, id, bytes, mimeType);
  return { imagePath: saved.imagePath, thumbnailPath: saved.thumbnailPath };
};

export function useMigrateCloset() {
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationMessage, setMigrationMessage] = useState<string | null>(null);

  async function migrateClosetFromCloud() {
    setIsMigrating(true);
    setMigrationMessage('Fetching your closet from the cloud…');
    try {
      const response = await createApiClient().request<GetClosetItemsResponse>('/closet/items');
      if (!response.success || !response.data) {
        setMigrationMessage(`Error: ${response.error?.message ?? 'Could not reach the server.'}`);
        return;
      }

      const items = response.data.items;
      if (items.length === 0) {
        setMigrationMessage('No closet items found in the cloud.');
        return;
      }

      setMigrationMessage(`Found ${items.length} item${items.length === 1 ? '' : 's'}. Downloading images and saving locally…`);
      const result = await migrateClosetItems(items, db, { downloadImage, saveImage: saveImageDep });

      const lines = [`Migrated ${result.migrated}, already present ${result.alreadyPresent}, failed ${result.failed}.`];
      if (result.failed > 0) {
        const failures = result.outcomes.filter((o) => o.status === 'failed');
        lines.push(...failures.map((f) => `• ${f.id}: ${(f as { reason: string }).reason}`));
      }
      setMigrationMessage(lines.join('\n'));
    } catch (error) {
      setMigrationMessage(`Error: ${error instanceof Error ? error.message : 'Unknown error.'}`);
    } finally {
      setIsMigrating(false);
    }
  }

  return { isMigrating, migrationMessage, migrateClosetFromCloud };
}
