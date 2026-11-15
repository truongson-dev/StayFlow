import { beforeEach, expect, it, vi } from 'vitest';
const native = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  getChannel: vi.fn(),
  setChannel: vi.fn(),
  permission: vi.fn(),
  intent: vi.fn(),
  url: vi.fn(),
}));
vi.mock('../storage', () => ({ createSecureStorage: () => ({ get: native.get, set: native.set }) }));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Linking: { sendIntent: native.intent, openURL: native.url },
}));
vi.mock('expo-constants', () => ({
  default: { expoConfig: { version: '1', android: { package: 'com.diid.stayflow' } } },
}));
vi.mock('expo-notifications', () => ({
  getNotificationChannelAsync: native.getChannel,
  setNotificationChannelAsync: native.setChannel,
  getPermissionsAsync: native.permission,
  AndroidImportance: { HIGH: 4, NONE: 0 },
}));
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  native.get.mockResolvedValue('dark');
  native.set.mockResolvedValue(undefined);
  native.getChannel.mockResolvedValue({ importance: 4, sound: 'default' });
  native.permission.mockResolvedValue({ granted: true });
});
it('restores appearance and retains the saved theme when persistence fails', async () => {
  const prefs = await import('./index');
  await prefs.hydrateAppearanceTheme();
  expect(prefs.getAppearanceTheme()).toBe('dark');
  const listener = vi.fn();
  const unsubscribe = prefs.subscribeAppearanceTheme(listener);
  native.set.mockRejectedValueOnce(new Error('storage'));
  await expect(prefs.setAppearanceTheme('light')).rejects.toThrow('storage');
  expect(prefs.getAppearanceTheme()).toBe('dark');
  expect(listener).not.toHaveBeenCalled();
  await prefs.setAppearanceTheme('light');
  expect(prefs.getAppearanceTheme()).toBe('light');
  expect(listener).toHaveBeenCalledOnce();
  unsubscribe();
});
it('reads Android-owned muted/blocked state without replacing the existing channel', async () => {
  const prefs = await import('./index');
  native.getChannel.mockResolvedValue({ importance: 0, sound: null });
  expect(await prefs.getNotificationSoundState()).toEqual({ allowed: false, enabled: false, sound: null });
  expect(native.setChannel).not.toHaveBeenCalled();
  await prefs.openNotificationSoundSettings();
  expect(native.intent).toHaveBeenCalledWith('android.settings.CHANNEL_NOTIFICATION_SETTINGS', [
    { key: 'android.provider.extra.APP_PACKAGE', value: 'com.diid.stayflow' },
    { key: 'android.provider.extra.CHANNEL_ID', value: 'staff-notifications' },
  ]);
});
it('opens display settings when Android has no direct font settings activity', async () => {
  const prefs = await import('./index');
  native.intent.mockRejectedValueOnce(new Error('No activity')).mockResolvedValueOnce(undefined);
  await prefs.openFontSettings();
  expect(native.intent.mock.calls.slice(-2)).toEqual([
    ['android.settings.FONT_SIZE_SETTINGS'],
    ['android.settings.DISPLAY_SETTINGS'],
  ]);
});
