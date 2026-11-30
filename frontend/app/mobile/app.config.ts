import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * The iOS development client is a separate App Store Connect app (`STAYFLOW_IOS_DEV_CLIENT=1`, set only by
 * tooling/ci/dev-client): its own bundle id and name, and plain HTTP allowed so it can reach a developer's Metro.
 * Every other build keeps the app identity of app.json.
 */
function isIosDevClient(): boolean {
  const value = process.env.STAYFLOW_IOS_DEV_CLIENT;
  if (value === undefined) return false;
  if (value !== '1') throw new Error('STAYFLOW_IOS_DEV_CLIENT must be 1 or unset');
  return true;
}

/** Firebase configuration is supplied by the deployment environment, never invented. */
export default function configure({ config }: ConfigContext): ExpoConfig {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  const googleServicesPlist = process.env.GOOGLE_SERVICES_PLIST;
  const devClient = isIosDevClient();
  return {
    ...config,
    name: devClient ? 'StayFlow Dev' : (config.name ?? 'StayFlow'),
    slug: config.slug ?? 'stayflow',
    ios: {
      ...config.ios,
      ...(googleServicesPlist ? { googleServicesFile: googleServicesPlist } : {}),
      ...(devClient
        ? {
            bundleIdentifier: 'com.diid.stayflow.dev',
            infoPlist: { ...config.ios?.infoPlist, NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } },
          }
        : {}),
    },
    android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
  };
}
