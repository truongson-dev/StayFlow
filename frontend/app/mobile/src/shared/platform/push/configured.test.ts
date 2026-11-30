import { beforeEach, expect, it, vi } from 'vitest';
const constants = vi.hoisted(() => ({ default: { expoConfig: null as null | { android?: object; ios?: object } } }));
vi.mock('expo-constants', () => constants);
const platform = vi.hoisted(() => ({ OS: 'android' }));
vi.mock('react-native', () => ({ Platform: platform }));
import { isPushConfigured } from './configured';

beforeEach(() => {
  constants.default.expoConfig = null;
  platform.OS = 'android';
});

it('expects push only from a build that carries a Firebase configuration', () => {
  expect(isPushConfigured()).toBe(false);
  constants.default.expoConfig = { android: { package: 'com.diid.stayflow' } };
  expect(isPushConfigured()).toBe(false);
  constants.default.expoConfig = { android: { package: 'com.diid.stayflow', googleServicesFile: './google.json' } };
  expect(isPushConfigured()).toBe(true);
});

it('requires the iOS Firebase configuration on iPhone', () => {
  platform.OS = 'ios';
  constants.default.expoConfig = { android: { googleServicesFile: './google.json' } };
  expect(isPushConfigured()).toBe(false);
  constants.default.expoConfig = { ios: { googleServicesFile: './GoogleService-Info.plist' } };
  expect(isPushConfigured()).toBe(true);
});
