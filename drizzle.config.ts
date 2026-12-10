import type { Config } from 'drizzle-kit';

// expo-sqlite driver, local-first migration Phase 2. Generated SQL lives in
// lib/db/migrations/ and is bundled into the app (via
// drizzle-orm/expo-sqlite/migrator's metadata.json) so it can run on first
// launch with no network/build-step dependency on-device.
export default {
  schema: './lib/db/schema.ts',
  out: './lib/db/migrations',
  dialect: 'sqlite',
  driver: 'expo',
} satisfies Config;
