module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      // Lets lib/db/migrations/migrations.js `import m0000 from './0000_....sql'`
      // as a raw string -- required by drizzle-orm/expo-sqlite's generated
      // migration bundle (see https://orm.drizzle.team/docs/get-started/expo-new).
      ['inline-import', { extensions: ['.sql'] }],
    ],
  };
};
