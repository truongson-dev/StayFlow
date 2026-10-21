import { afterEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import configure from '../../app/mobile/app.config.ts';

afterEach(() => vi.unstubAllEnvs());

const appJson = JSON.parse(readFileSync(new URL('../../app/mobile/app.json', import.meta.url), 'utf8')).expo;
const resolve = () => configure({ config: JSON.parse(JSON.stringify(appJson)), projectRoot: '' });

test('without DIROOM_IOS_DEV_CLIENT the app identity is exactly app.json', () => {
  vi.stubEnv('DIROOM_IOS_DEV_CLIENT', undefined);
  assert.deepEqual(resolve(), appJson);
});

test('the iOS dev client is its own app that may load plain HTTP, and nothing else changes', () => {
  vi.stubEnv('DIROOM_IOS_DEV_CLIENT', '1');
  const config = resolve();
  assert.equal(config.name, 'DiRoom Dev');
  assert.equal(config.ios.bundleIdentifier, 'com.diid.diroom.dev');
  assert.deepEqual(config.ios.infoPlist, { NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } });
  assert.deepEqual(
    { ...config, name: appJson.name, ios: { ...config.ios, bundleIdentifier: appJson.ios.bundleIdentifier } },
    { ...appJson, ios: { ...appJson.ios, infoPlist: config.ios.infoPlist } },
  );
  assert.equal(config.android.package, 'com.diid.diroom');
});

test('the dev client keeps Info.plist keys another source already set', () => {
  vi.stubEnv('DIROOM_IOS_DEV_CLIENT', '1');
  const { ios } = configure({
    config: { ...appJson, ios: { ...appJson.ios, infoPlist: { UIFileSharingEnabled: true } } },
    projectRoot: '',
  });
  assert.deepEqual(ios.infoPlist, {
    UIFileSharingEnabled: true,
    NSAppTransportSecurity: { NSAllowsArbitraryLoads: true },
  });
});

test('any other DIROOM_IOS_DEV_CLIENT value stops the build instead of choosing an app', () => {
  for (const value of ['', '0', 'true', 'yes', ' 1']) {
    vi.stubEnv('DIROOM_IOS_DEV_CLIENT', value);
    assert.throws(resolve, /DIROOM_IOS_DEV_CLIENT must be 1 or unset/, JSON.stringify(value));
  }
});
