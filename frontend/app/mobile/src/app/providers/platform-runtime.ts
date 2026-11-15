import { createNativeUpdatePort } from './app-update-port';
import { createRequestActivity, createHttpClient } from '@repo/shared/api';
import { createAppUpdateMonitor, storedAppUpdateDismissal } from '@repo/features/monitor-app-update';
import { sessionStorageKey } from '@repo/features/remember-session';
import { createNativeSessionStorage } from '../../shared/platform';
import type { AppConfig } from '@repo/shared/config';
import { createAppRuntime } from './runtime';
import { mobileTelemetry } from './client-telemetry';
import { createCommunicationRuntime } from './communication-runtime';
import { createScopedOperations } from './scoped-operations';
import { fetch as expoFetch } from 'expo/fetch';
import { createNativeVoiceMedia, nativeMonotonicNow } from '../../shared/platform';
import { createNativeMultipartPort } from '../../shared/platform';
import { createNativePushToken } from '../../shared/platform';
import {
  createSecureStorage,
  getAppLanguage,
  prepareMobileInstallation,
  type VoiceNotificationCopy,
} from '../../shared/platform';
import { accommodationConfig } from '../config';
import { translateApp } from './i18n';

// Read at join time so the foreground notification follows the in-app language, not Android's.
const voiceNotification = (channelName: string | undefined): VoiceNotificationCopy => ({
  channel: translateApp('Bộ đàm'),
  description: translateApp('Duy trì nghe bộ đàm khi tắt màn hình'),
  title: translateApp('Đang nghe kênh {0}', channelName ?? translateApp('Bộ đàm')),
  text: translateApp('Bộ đàm vẫn hoạt động khi tắt màn hình'),
  open: translateApp('Mở app'),
  leave: translateApp('Rời kênh'),
});

/** Concrete adapters are composed here; shared business code only sees ports. */
export function createPlatformRuntime(config: AppConfig) {
  const activity = createRequestActivity();
  const telemetry = mobileTelemetry(config.apiBaseUrl);
  const persistenceKey = sessionStorageKey(config.apiBaseUrl, 'global');
  const runtime = createAppRuntime(config, {
    telemetry,
    fetcher: expoFetch as typeof fetch,
    onRequestStart: activity.start,
    now: nativeMonotonicNow,
    getLanguage: getAppLanguage,
    accommodationId: accommodationConfig.id,
    persistence: { storage: createNativeSessionStorage(), key: persistenceKey },
  });
  const multipart = createNativeMultipartPort();
  const platform = {
    streamFetch: expoFetch as typeof fetch,
    createMedia: (options?: Parameters<typeof createNativeVoiceMedia>[0]) =>
      createNativeVoiceMedia({ ...options, notification: voiceNotification }),
    push: {
      getLanguage: getAppLanguage,
      tokens: createNativePushToken(),
      storage: createSecureStorage(),
      // Device ID is a stable local identifier, never a credential or authorization proof.
      createDeviceId: () =>
        `mobile-${Date.now().toString(36)}-${Array.from({ length: 4 }, () =>
          Math.floor(Math.random() * 0x100000000)
            .toString(16)
            .padStart(8, '0'),
        ).join('')}`,
    },
  };
  const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, platform);
  return {
    ...runtime,
    telemetry,
    prepareInstallation: () => prepareMobileInstallation(persistenceKey),
    updates: createAppUpdateMonitor(
      createNativeUpdatePort(
        createHttpClient({ baseUrl: config.apiBaseUrl, telemetry }),
        () =>
          communication.isBusy() || activity.busy() || runtime.queryClient.isMutating() > 0 || runtime.isTransitioning,
        storedAppUpdateDismissal(createSecureStorage()),
      ),
    ),
    get activeTransition() {
      return runtime.activeTransition;
    },
    get isTransitioning() {
      return runtime.isTransitioning;
    },
    multipart,
    communication,
    operations: (accommodationId: string, isActive?: (method: string) => boolean) =>
      createScopedOperations(runtime, accommodationId, multipart, isActive),
  };
}

export type PlatformRuntime = ReturnType<typeof createPlatformRuntime>;
