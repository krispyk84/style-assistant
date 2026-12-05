const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Treat .sql files as source (raw-text-importable via babel-plugin-inline-import)
// rather than Metro's default asset pipeline -- required by the generated
// Drizzle migration bundle in lib/db/migrations/migrations.js.
config.resolver.sourceExts.push('sql');

module.exports = config;
