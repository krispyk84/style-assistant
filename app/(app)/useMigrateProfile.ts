// One-time "Import Profile from Cloud" action, same role as
// useMigrateCloset.ts played for closet items. Calls apiProfileService
// directly (not the resolved services/profile, which now reads/writes
// SQLite exclusively) so this always talks to the still-live backend
// regardless of local-first resolution.

import { useState } from 'react';
import { db } from '@/lib/db/client';
import { apiProfileService } from '@/services/profile/api-profile-service';
import { migrateProfile } from '@/lib/migration/migrate-profile';

export function useMigrateProfile() {
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationMessage, setMigrationMessage] = useState<string | null>(null);

  async function migrateProfileFromCloud() {
    setIsMigrating(true);
    setMigrationMessage('Fetching your profile from the cloud…');
    try {
      const response = await apiProfileService.loadSession();
      if (!response.success) {
        setMigrationMessage(`Error: ${response.error?.message ?? 'Could not reach the server.'}`);
        return;
      }

      const result = await migrateProfile(response.data?.profile ?? null, response.data?.onboardingCompleted ?? false, db);

      if (result.status === 'migrated') {
        setMigrationMessage('Profile imported successfully.');
      } else if (result.status === 'already-present') {
        setMigrationMessage('You already have a profile on this device — nothing was overwritten.');
      } else {
        setMigrationMessage('No profile found in the cloud.');
      }
    } catch (error) {
      setMigrationMessage(`Error: ${error instanceof Error ? error.message : 'Unknown error.'}`);
    } finally {
      setIsMigrating(false);
    }
  }

  return { isMigrating, migrationMessage, migrateProfileFromCloud };
}
