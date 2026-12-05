// Local-first SQLite client (Phase 2 of the local-first migration).
//
// Not wired into the app yet -- this module and the repositories built on
// top of it are new, inert infrastructure. Nothing in the running app
// imports this file until a later phase (see docs/architecture/
// local-first-migration-assessment.md's roadmap §13) actually moves a
// screen's data source over to it. Building it now, separately from that
// cutover, keeps this phase's change risk at zero for the shipping app.

import { openDatabaseSync } from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';

export const DATABASE_NAME = 'vesture.db';

// A single process-wide connection, same convention as backend/src/db/prisma.ts's
// singleton (one real connection, reused everywhere, not re-opened per call).
export const expoDb = openDatabaseSync(DATABASE_NAME, { enableChangeListener: true });

export const db = drizzle(expoDb, { schema });

export type VestureDb = typeof db;
