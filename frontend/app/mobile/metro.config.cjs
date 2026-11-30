const { createHash } = require('node:crypto');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.maxWorkers = process.env.CI_METRO_WORKERS === '4' ? 4 : 2;
// Expo inlines these values into bundles. A changed instance must not reuse
// transforms compiled with another backend or accommodation configuration.
const publicEnvironment = Object.keys(process.env)
  .filter((key) => key.startsWith('EXPO_PUBLIC_'))
  .sort()
  .map((key) => [key, process.env[key]]);
config.cacheVersion = `${config.cacheVersion || ''}:${createHash('sha256')
  .update(JSON.stringify(publicEnvironment))
  .digest('hex')}`;
module.exports = config;
