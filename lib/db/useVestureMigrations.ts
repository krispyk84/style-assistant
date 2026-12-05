// Thin wrapper around drizzle-orm's Expo migration hook, for whichever
// later phase mounts it at the app root (e.g. app/_layout.tsx) to gate
// first paint until pending migrations have applied. Not called anywhere
// yet -- see lib/db/client.ts's header comment.

import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { db } from './client';
import migrations from './migrations/migrations';

export function useVestureMigrations() {
  return useMigrations(db, migrations);
}
