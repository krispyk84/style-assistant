// Local-first SQLite client (Phase 2 of the local-first migration).
//
// This is the LIVE store: the running app reads and writes through this
// module (via services/closet/local-first-closet-service.ts and the other
// repositories built on top of it), and useVestureMigrations() is mounted
// at the app root (app/_layout.tsx) and gates first paint. The "not wired
// yet" note that used to live here went stale at the Phase 5/6 cutover.

import { openDatabaseSync } from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';

export const DATABASE_NAME = 'vesture.db';

// A single process-wide connection, same convention as backend/src/db/prisma.ts's
// singleton (one real connection, reused everywhere, not re-opened per call).
export const expoDb = openDatabaseSync(DATABASE_NAME, { enableChangeListener: true });

export const db = drizzle(expoDb, { schema });

export type VestureDb = typeof db;
