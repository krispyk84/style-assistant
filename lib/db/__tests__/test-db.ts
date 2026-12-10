// Test-only helper: a fresh in-memory SQLite database, migrated with the
// exact same generated SQL (lib/db/migrations/*.sql) the real app applies
// on-device via expo-sqlite -- just through better-sqlite3 instead, since
// expo-sqlite is a native module that can't run under vitest/Node. This is
// why every repository function takes an injectable `database` parameter
// (defaulting to the real expo-sqlite-backed singleton for production
// callers) rather than importing lib/db/client.ts's singleton directly:
// it's what makes repository logic testable against a REAL SQLite engine
// and the REAL migration output, not a hand-rolled approximation of the
// schema.

import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from '../schema';

export function createTestDb() {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: './lib/db/migrations' });
  return db;
}

export type TestDb = ReturnType<typeof createTestDb>;
