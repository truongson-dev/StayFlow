import { translateUi } from '../../shared/lib';
import { createExtensionUpdatePort } from './app-update-port';
import { createHttpClient, createRequestActivity } from '@repo/shared/api';
import { createAppUpdateMonitor, storedAppUpdateDismissal } from '@repo/features/monitor-app-update';
import { createCheckinHandoffRuntime } from './checkin-handoff-runtime';
import { createPmsRuntime } from './pms-runtime';
import { sessionStorageKey } from '@repo/features/remember-session';
import {
  createBrowserSessionStorage,
  getBrowserOnline,
  getUiLanguage,
  subscribeBrowserOnline,
} from '../../shared/platform';
import type { AppConfig } from '@repo/shared/config';
import { createAppRuntime } from './runtime';
import { extensionTelemetry } from './client-telemetry';
import { accommodationConfig } from '../config';
import { createNotificationRuntime } from './notification-runtime';
import { createCommunicationRuntime } from './communication-runtime';
import { createScopedOperations } from './scoped-operations';
import { createBrowserVoiceMedia } from '../../shared/platform';
import { createBrowserMultipartPort } from '../../shared/platform';

/** Concrete adapters are composed here; shared business code only sees ports. */
export function createPlatformRuntime(config: AppConfig) {
  const activity = createRequestActivity();
  const telemetry = extensionTelemetry(config.apiBaseUrl);
  const runtime = createAppRuntime(config, {
    telemetry,
    getLanguage: getUiLanguage,
    fetcher: fetch,
    onRequestStart: activity.start,
    persistence: { storage: createBrowserSessionStorage(), key: sessionStorageKey(config.apiBaseUrl, 'global') },
    ownerAccommodationId: accommodationConfig.id,
  });
  const multipart = createBrowserMultipartPort();
  const platform = {
    streamFetch: fetch,
    createMedia: () => createBrowserVoiceMedia({ onPlaybackError: runtime.reportError }),
  };
  const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, platform);
  return {
    ...runtime,
    telemetry,
    updates: createAppUpdateMonitor(
      createExtensionUpdatePort(
        createHttpClient({ baseUrl: config.apiBaseUrl, telemetry }),
        () =>
          communication.isBusy() || activity.busy() || runtime.queryClient.isMutating() > 0 || runtime.isTransitioning,
        () => window.confirm(translateUi('Đã lưu dữ liệu ở mọi cửa sổ StayFlow? Tải lại sẽ đóng nội dung đang nhập.')),
        storedAppUpdateDismissal(createBrowserSessionStorage()),
      ),
    ),
    get activeTransition() {
      return runtime.activeTransition;
    },
    get isTransitioning() {
      return runtime.isTransitioning;
    },
    multipart,
    pms: createPmsRuntime(runtime),
    checkinHandoffs: createCheckinHandoffRuntime(runtime, config.apiBaseUrl, platform.streamFetch),
    notifications: createNotificationRuntime(runtime, config.apiBaseUrl, platform.streamFetch),
    communication,
    operations: (accommodationId: string) =>
      createScopedOperations(runtime, accommodationId, multipart, {
        storage: createBrowserSessionStorage(),
        subscribeOnline: (online) =>
          subscribeBrowserOnline(() => {
            if (getBrowserOnline()) online();
          }),
      }),
  };
}

export type PlatformRuntime = ReturnType<typeof createPlatformRuntime>;
