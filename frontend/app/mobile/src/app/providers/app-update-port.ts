import { AppState, Linking, NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import type { HttpClient } from '@repo/shared/api';
import {
  isNewerAppBuild,
  readPublishedAppUpdate,
  type AppUpdateNotice,
  type AppUpdatePolicy,
  type InstalledApp,
} from '@repo/entities/app-update';
import type { AppUpdatePort, UpdateActionResult } from '@repo/features/monitor-app-update';

/** Google Play in-app updates plus the installed build (plugins/AppUpdates.kt). */
type PlayUpdates = {
  installed(): Promise<{ build: string; playInstalled: boolean }>;
  check(): Promise<{ action: 'none' | 'download' | 'downloading' | 'restart'; build: number; fraction?: number }>;
  apply(build: number, restart: boolean): Promise<UpdateActionResult>;
  addListener(name: string): void;
  removeListeners(count: number): void;
};
/** CFBundleVersion of the running app (modules/stayflow-ios-services). */
type IOSServices = { installedBuild(): string | null };

/** Destinations the backend may name: the store, a Play test opt-in, TestFlight. Anything else is never opened. */
const destination = (url: string | null | undefined) =>
  url && /^https:\/\/[^\s]+$/.test(url)
    ? url
    : url && Platform.OS === 'ios' && /^itms-beta:\/\/[^\s]+$/.test(url)
      ? url
      : null;

/**
 * Detection always reads the backend's published policy for this platform and compares builds (Android versionCode,
 * iOS CFBundleVersion), so a sideloaded APK or a TestFlight build learns about new builds too. Installing: a
 * Play-installed Android app uses Play's in-app flexible update when Play offers it; every other install opens the
 * destination the backend names for this environment (Play listing, Play internal test, App Store, TestFlight).
 */
export function createNativeUpdatePort(
  client: HttpClient,
  isBusy: () => boolean,
  dismissal?: AppUpdatePort['dismissal'],
): AppUpdatePort {
  const play = NativeModules.StayFlowAppUpdates as PlayUpdates | undefined;
  const platform = Platform.OS === 'android' ? 'ANDROID' : Platform.OS === 'ios' ? 'IOS' : null;
  let installed: Promise<{ build: string; playInstalled: boolean } | null> | undefined;
  let report: ((fraction: number | null) => void) | undefined;
  const readInstalled = () =>
    (installed ??= (async () => {
      if (platform === 'ANDROID') return play ? play.installed() : null;
      const build = requireOptionalNativeModule<IOSServices>('StayFlowIOSServices')?.installedBuild() ?? null;
      return build ? { build, playInstalled: false } : null;
    })().catch((cause: unknown) => {
      installed = undefined;
      throw cause;
    }));
  const readPolicy = async (signal: AbortSignal): Promise<AppUpdatePolicy | null> => {
    if (!platform) return null;
    const current = await readInstalled();
    // Without the running build nothing can be compared: report a failed check, never "up to date".
    if (!current) throw new Error('Installed build unavailable');
    const policy = await readPublishedAppUpdate(client, platform, signal);
    return policy && isNewerAppBuild(policy.build, current.build) ? policy : null;
  };
  const inactive = () => isBusy() || AppState.currentState !== 'active';
  return {
    dismissal,
    poll: false,
    active: () => AppState.currentState === 'active',
    installed: async (): Promise<InstalledApp | null> => {
      const current = await readInstalled();
      return { version: Constants.expoConfig?.version ?? '', build: current?.build };
    },
    progress: (listener) => {
      report = listener;
      const native =
        platform === 'ANDROID' && play
          ? new NativeEventEmitter(NativeModules.StayFlowAppUpdates).addListener(
              'StayFlowAppUpdateProgress',
              (event: { fraction?: number }) => listener(typeof event?.fraction === 'number' ? event.fraction : null),
            )
          : undefined;
      return () => {
        if (report === listener) report = undefined;
        native?.remove();
      };
    },
    subscribe: (listener) => {
      const subscription = AppState.addEventListener('change', () => listener());
      const native =
        platform === 'ANDROID' && play
          ? new NativeEventEmitter(NativeModules.StayFlowAppUpdates).addListener('StayFlowAppUpdateChanged', () =>
              listener(true),
            )
          : undefined;
      return () => {
        subscription.remove();
        native?.remove();
      };
    },
    check: async (signal) => {
      const policy = await readPolicy(signal);
      if (!policy) return null;
      const notice: AppUpdateNotice = {
        id: `${policy.platform}:${policy.build}`,
        version: policy.version,
        build: policy.build,
        notes: policy.notes || undefined,
        url: destination(policy.storeUrl) ?? undefined,
        action: 'store',
      };
      if (platform === 'ANDROID' && play && (await readInstalled())?.playInstalled) {
        // Play may not offer the build yet (review, rollout): the listing still works, so keep `store`.
        const info = await play.check().catch(() => null);
        if (info && info.action !== 'none') {
          report?.(info.action === 'downloading' && typeof info.fraction === 'number' ? info.fraction : null);
          return { ...notice, build: String(info.build), action: info.action };
        }
      }
      return notice;
    },
    apply: async (notice) => {
      if (inactive()) return 'busy';
      if (notice.action === 'download' || notice.action === 'restart') {
        // The restart is confirmed by the user in the update sheet before this runs.
        if (!play || platform !== 'ANDROID') return 'cancelled';
        return play.apply(Number(notice.build), notice.action === 'restart');
      }
      if (notice.action !== 'store') return 'cancelled';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      const policy = await readPolicy(controller.signal).finally(() => clearTimeout(timer));
      if (!policy || `${policy.platform}:${policy.build}` !== notice.id) return 'cancelled';
      const url = destination(policy.storeUrl);
      // Shown as "Chưa thể cập nhật": the backend named no destination this device may open.
      if (!url) throw new Error('No install destination');
      if (inactive()) return 'busy';
      await Linking.openURL(url);
      return 'started';
    },
  };
}
