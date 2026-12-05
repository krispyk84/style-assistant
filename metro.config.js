const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Treat .sql files as source (raw-text-importable via babel-plugin-inline-import)
// rather than Metro's default asset pipeline -- required by the generated
// Drizzle migration bundle in lib/db/migrations/migrations.js.
config.resolver.sourceExts.push('sql');

// domain/ is shared between this Expo app and the Node backend
// (docs/architecture/local-first-migration-assessment.md, Phase 1). The
// backend's moduleResolution ("NodeNext") requires every relative import
// to end in a literal ".js" extension even though the real files are
// ".ts" -- standard, unavoidable Node ESM behavior, not a backend quirk.
// tsc's "bundler" resolution (what this app's own tsconfig uses) already
// tolerates that convention when TYPE-CHECKING domain/'s files, which is
// why `tsc --noEmit` passed clean the whole time this went unnoticed --
// but Metro's actual bundler resolver does NOT fall back from a literal
// ".js" specifier to the ".ts" file that really exists, and fails the
// build the first time any domain/ file actually gets pulled into a real
// screen's import graph (confirmed directly: `expo export` failed on
// domain/closet/closet-prompt-builders.ts's `from './closet-matching-vocabulary.js'`
// the moment services/closet/local-first-closet-service.ts started
// importing it transitively). This hook is the fix: for any import
// specifier ending in ".js" that Metro's default resolution can't find,
// retry the same path with a ".ts"/".tsx" extension instead.
const originalResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  try {
    return (originalResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
  } catch (error) {
    if (!moduleName.endsWith('.js') || !moduleName.startsWith('.')) throw error;
    const withoutJs = moduleName.slice(0, -3);
    for (const ext of ['.ts', '.tsx']) {
      try {
        return context.resolveRequest(context, `${withoutJs}${ext}`, platform);
      } catch {
        // try the next extension
      }
    }
    throw error;
  }
};

module.exports = config;
