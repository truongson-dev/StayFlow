/** Every app reads its published release on start, when it comes back to the foreground and on its poll. */
const appUpdatePath = /^\/api\/configuration\/app-updates\/public\/(ANDROID|IOS|EXTENSION|CONSOLE)$/;

/**
 * Answers the public release read like the configuration endpoint, or `undefined` for any other path. A fixture that
 * publishes nothing answers `{ policy: null }`, so the app stays quiet; a test that shows an update passes the release
 * it publishes (at least `version` and `build`).
 */
export function appUpdateFixture(path, release = null) {
  const platform = path.match(appUpdatePath)?.[1];
  if (!platform) return undefined;
  return {
    policy: release && {
      platform,
      notes: '',
      storeUrl: null,
      published: true,
      revision: 1,
      updatedAt: new Date().toISOString(),
      ...release,
    },
  };
}
