import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { createSecureStorage } from '../storage';
import { createStaffChannel, staffChannelId as channelId } from '../push/channel';

export type AppearanceTheme = 'light' | 'dark';
const storage = createSecureStorage();
const themeKey = 'stayflow.preferences.theme.v1';
let theme: AppearanceTheme = 'light';
let hydration: Promise<void> | undefined;
const listeners = new Set<() => void>();
export const getAppearanceTheme = () => theme;
export const subscribeAppearanceTheme = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export function hydrateAppearanceTheme() {
  return (hydration ??= storage
    .get(themeKey)
    .then((value) => {
      if (value === 'light' || value === 'dark') {
        theme = value;
        listeners.forEach((listener) => listener());
      }
    })
    .catch((error) => {
      hydration = undefined;
      throw error;
    }));
}
export async function setAppearanceTheme(value: AppearanceTheme) {
  await hydrateAppearanceTheme();
  await storage.set(themeKey, value);
  theme = value;
  listeners.forEach((listener) => listener());
}
export const appVersion = Constants.expoConfig?.version;
async function channel() {
  return (await Notifications.getNotificationChannelAsync(channelId)) ?? (await createStaffChannel());
}
export async function getNotificationSoundState() {
  const [settings, permission] = await Promise.all([channel(), Notifications.getPermissionsAsync()]);
  return {
    allowed: permission.granted && settings?.importance !== Notifications.AndroidImportance.NONE,
    enabled: Boolean(settings?.sound),
    sound: settings?.sound ?? null,
  };
}
export async function openNotificationSoundSettings() {
  await channel();
  if (Platform.OS !== 'android' || !Constants.expoConfig?.android?.package) return Linking.openSettings();
  await Linking.sendIntent('android.settings.CHANNEL_NOTIFICATION_SETTINGS', [
    { key: 'android.provider.extra.APP_PACKAGE', value: Constants.expoConfig.android.package },
    { key: 'android.provider.extra.CHANNEL_ID', value: channelId },
  ]);
}
export async function openFontSettings() {
  if (Platform.OS !== 'android') return Linking.openSettings();
  try {
    await Linking.sendIntent('android.settings.FONT_SIZE_SETTINGS');
  } catch {
    await Linking.sendIntent('android.settings.DISPLAY_SETTINGS');
  }
}
export async function openHotelContact(kind: 'phone' | 'email', value: string) {
  await Linking.openURL(
    kind === 'phone' ? `tel:${value.replace(/[^+\d]/g, '')}` : `mailto:${encodeURIComponent(value)}`,
  );
}
