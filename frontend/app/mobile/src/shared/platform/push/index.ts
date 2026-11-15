import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { PushTokenPort } from '@repo/shared/platform';
import { createStaffChannel } from './channel';
import { iosFcm } from './ios-fcm';

function fcmToken(token: Notifications.DevicePushToken): string {
  if (token.type !== 'android' || typeof token.data !== 'string' || !token.data.trim()) {
    throw new Error('No valid Android FCM device token was returned');
  }
  return token.data;
}

/** Raw FCM registration for both platforms. iOS maps Expo APNs through Firebase Messaging. */
export function createNativePushToken(): PushTokenPort {
  return {
    async getToken() {
      if (Platform.OS !== 'android' && Platform.OS !== 'ios') throw new Error('Native push is unavailable');
      // Android 13 requires a channel before showing the permission prompt.
      if (Platform.OS === 'android') await createStaffChannel();
      let permission = await Notifications.getPermissionsAsync();
      // A permission the system will no longer prompt for is never requested again: Android answers at once without a
      // dialog, but the request still pauses and resumes the app, and every resume registers push again.
      if (!permission.granted && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) throw new Error('Notification permission was denied');
      const token = await Notifications.getDevicePushTokenAsync();
      if (Platform.OS === 'ios') {
        if (token.type !== 'ios' || typeof token.data !== 'string' || !token.data.trim())
          throw new Error('No valid iOS APNs device token was returned');
        const fcm = await iosFcm().getFcmToken(token.data);
        if (!fcm.trim()) throw new Error('No valid iOS FCM device token was returned');
        return fcm;
      }
      return fcmToken(token);
    },
    subscribe(listener) {
      if (Platform.OS === 'ios') {
        const module = iosFcm();
        let active = true;
        const subscription = module.addListener('onFcmToken', ({ token }) => {
          if (active && typeof token === 'string' && token.trim()) listener(token);
        });
        // APNs can also rotate; map the replacement before registering it.
        const apns = Notifications.addPushTokenListener((token) => {
          if (token.type !== 'ios' || typeof token.data !== 'string' || !token.data.trim()) return;
          void module
            .getFcmToken(token.data)
            .then((value) => {
              if (active && value.trim()) listener(value);
            })
            .catch(() => {
              /* A failed rotation never replaces the last valid registration. */
            });
        });
        return () => {
          active = false;
          subscription.remove();
          apns.remove();
        };
      }
      if (Platform.OS !== 'android') throw new Error('Native push is unavailable');
      const subscription = Notifications.addPushTokenListener((token) => {
        // An unusable rotation must never replace the registered device token.
        if (token.type === 'android' && typeof token.data === 'string' && token.data.trim()) {
          listener(token.data);
        }
      });
      return () => subscription.remove();
    },
  };
}
