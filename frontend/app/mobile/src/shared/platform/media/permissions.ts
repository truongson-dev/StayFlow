import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import type {
  StoragePort,
  VoiceBackgroundAccessPort,
  VoicePermission,
  VoicePermissionsPort,
  VoicePermissionState,
} from '@repo/shared/platform';
import { createSecureStorage } from '../storage';

/** How long the app has to be active again after a system permission dialog closed over it. */
const foregroundReturnMs = 2_000;
/** POST_NOTIFICATIONS exists, and must be asked for, from Android 13. */
const notificationsApi = 33;

/**
 * Android pauses the activity under a permission dialog and delivers the answer before AppState says `active`
 * again, so the join that follows is only started once the app had a moment to return.
 */
function returnsToForeground(): Promise<boolean> {
  if (AppState.currentState === 'active') return Promise.resolve(true);
  return new Promise((resolve) => {
    const settle = (active: boolean) => {
      clearTimeout(timer);
      subscription.remove();
      resolve(active);
    };
    const timer = setTimeout(() => settle(false), foregroundReturnMs);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') settle(true);
    });
  });
}

/**
 * Android only reports "do not ask again" as the answer to a request, and then never says so again. It is written
 * down here, on the device, so it outlives every channel resource and the app process.
 */
const blockedKey = (permission: VoicePermission) => `stayflow.permissions.${permission}.blocked.v1`;
/** An optional permission is asked once: the answer, or the user's choice to skip it, is kept the same way. */
const askedKey = (permission: VoicePermission) => `stayflow.permissions.${permission}.asked.v1`;

/**
 * What a voice session needs on Android, in display order and in the one place that says which of it is required.
 * The microphone and the battery-optimization exemption (that keeps the session alive with the screen off) are
 * required. Notifications (Android 13+) only make the foreground service visible, which Android still permits when
 * they are denied, so they are asked once and the session goes on without them.
 */
const needs: readonly { permission: VoicePermission; required: boolean; since?: number }[] = [
  { permission: 'microphone', required: true },
  { permission: 'notifications', required: false, since: notificationsApi },
  { permission: 'background', required: true },
];

export function createAndroidVoicePermissions(
  backgroundAccess: VoiceBackgroundAccessPort,
  storage: StoragePort = createSecureStorage(),
): VoicePermissionsPort {
  const needed = needs.filter(({ since = 0 }) => Number(Platform.Version) >= since);
  const system = {
    microphone: PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    notifications: PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  } as const;

  async function stateOf({ permission, required }: (typeof needed)[number]): Promise<VoicePermissionState> {
    // The battery exemption is a settings screen of its own and is never "blocked" nor "asked".
    if (permission === 'background')
      return { permission, status: (await backgroundAccess.check()) ? 'granted' : 'denied', required, asked: false };
    const [granted, blocked, asked] = await Promise.all([
      PermissionsAndroid.check(system[permission]),
      storage.get(blockedKey(permission)),
      storage.get(askedKey(permission)),
    ]);
    if (granted) {
      // A permission taken away later is a new question.
      await forget(permission, blocked !== null, asked !== null);
      return { permission, status: 'granted', required, asked: false };
    }
    return { permission, status: blocked === null ? 'denied' : 'blocked', required, asked: asked !== null };
  }
  async function forget(permission: VoicePermission, blocked: boolean, asked: boolean) {
    await Promise.all([
      blocked ? storage.remove(blockedKey(permission)) : undefined,
      asked ? storage.remove(askedKey(permission)) : undefined,
    ]);
  }

  return {
    async check() {
      const states: VoicePermissionState[] = [];
      for (const need of needed) states.push(await stateOf(need));
      return states;
    },
    async request(permission) {
      if (permission === 'background') {
        await backgroundAccess.request();
        return backgroundAccess.getState() === 'allowed' ? 'granted' : 'denied';
      }
      const answer = await PermissionsAndroid.request(system[permission]);
      await returnsToForeground();
      if (answer === PermissionsAndroid.RESULTS.GRANTED) {
        await forget(permission, true, true);
        return 'granted';
      }
      await storage.set(askedKey(permission), 'asked');
      if (answer === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        await storage.set(blockedKey(permission), 'blocked');
        return 'blocked';
      }
      // The system showed the question, so nothing blocks it: a block written down earlier is out of date (the
      // system resets a permission to "ask every time", and unused apps lose theirs).
      await storage.remove(blockedKey(permission));
      return 'denied';
    },
    skip: (permission) => storage.set(askedKey(permission), 'asked'),
    openSettings: () => Linking.openSettings(),
    subscribe(listener) {
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') listener();
      });
      return () => subscription.remove();
    },
  };
}
