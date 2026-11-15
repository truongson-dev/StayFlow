import { browser } from 'wxt/browser';
import type { HttpClient } from '@repo/shared/api';
import { isNewerAppBuild, readPublishedAppUpdate } from '@repo/entities/app-update';
import type { AppUpdatePort } from '@repo/features/monitor-app-update';
import { isDocumentForeground, subscribeDocumentForeground } from '../../shared/platform';

const pendingKey = 'stayflow.pending-extension-update';

/**
 * How this copy of the extension gets new builds. Chrome Web Store installs (production receptionists) update through
 * Chrome; an unpacked folder (`development`, the staging/QA zip) never updates by itself. `management.getSelf` needs no
 * permission; where it is missing, Chrome's own `update_url`, which the Web Store adds to installed manifests, decides.
 */
async function updatesThroughStore(): Promise<boolean> {
  try {
    const self = await browser.management?.getSelf?.();
    if (self?.installType) return self.installType !== 'development';
  } catch {
    // Fall through to the manifest.
  }
  return 'update_url' in browser.runtime.getManifest();
}

/**
 * The side panel reads the backend's published EXTENSION policy (written by the release pipeline after each ship) on
 * start, when it becomes visible and every 30 minutes, and compares builds with the manifest version. What "Cập nhật"
 * does depends on the install: a store install asks Chrome for the build and, once Chrome has downloaded it (the
 * background's `onUpdateAvailable`), reloads into it; an unpacked install follows the zip guide.
 */
export function createExtensionUpdatePort(
  client: HttpClient,
  isBusy: () => boolean,
  confirmReload: () => boolean,
  dismissal?: AppUpdatePort['dismissal'],
): AppUpdatePort {
  const manifest = () => browser.runtime.getManifest();
  const downloaded = async () => {
    const value = (await browser.storage.local.get(pendingKey))[pendingKey];
    return typeof value === 'string' && isNewerAppBuild(value, manifest().version) ? value : null;
  };
  return {
    dismissal,
    poll: true,
    pollInterval: 30 * 60_000,
    active: isDocumentForeground,
    installed: async () => ({ version: manifest().version_name ?? manifest().version, build: manifest().version }),
    subscribe: (listener) => {
      // Chrome finished downloading the store build: recheck at once so the notice turns into the reload.
      const changed = (changes: Record<string, unknown>, area: string) => {
        if (area === 'local' && pendingKey in changes) listener(true);
      };
      const stopVisibility = subscribeDocumentForeground(() => listener());
      browser.storage.onChanged.addListener(changed);
      return () => {
        stopVisibility();
        browser.storage.onChanged.removeListener(changed);
      };
    },
    check: async (signal) => {
      const policy = await readPublishedAppUpdate(client, 'EXTENSION', signal);
      if (!policy || !isNewerAppBuild(policy.build, manifest().version)) return null;
      const store = await updatesThroughStore();
      return {
        id: `${policy.platform}:${policy.build}`,
        version: policy.version,
        build: policy.build,
        notes: policy.notes || undefined,
        url: policy.storeUrl && /^https:\/\/[^\s]+$/.test(policy.storeUrl) ? policy.storeUrl : undefined,
        action: !store ? 'guide' : (await downloaded()) ? 'reload' : 'fetch',
      };
    },
    apply: async (notice) => {
      // Chrome downloads in the background and reports through `onUpdateAvailable`; this press only asks for it.
      if (notice.action === 'fetch') {
        await browser.runtime.requestUpdateCheck();
        return 'started';
      }
      if (notice.action !== 'guide' && notice.action !== 'reload') return 'cancelled';
      if (notice.action === 'reload' && !(await downloaded())) return 'cancelled';
      // Reload affects every Extension document. Require other views to be closed first.
      const hasOtherViews = async () => {
        if (!browser.runtime.getContexts) return true;
        const contexts = await browser.runtime.getContexts({});
        const userViews = new Set(['TAB', 'POPUP', 'SIDE_PANEL']);
        return contexts.filter((context) => userViews.has(context.contextType)).length > 1;
      };
      if ((await hasOtherViews()) || isBusy()) return 'busy';
      // The user explicitly confirms saving the current view before reload.
      if (!confirmReload()) return 'cancelled';
      if ((await hasOtherViews()) || isBusy()) return 'busy';
      browser.runtime.reload();
      return 'started';
    },
  };
}

/**
 * Registered synchronously by the background entrypoint, not by a transient side panel. While this listener exists
 * Chrome holds a downloaded store build until `runtime.reload()` instead of swapping it under open work.
 */
export function registerExtensionUpdateEvents() {
  browser.runtime.onUpdateAvailable.addListener((details) => {
    void browser.storage.local.set({ [pendingKey]: details.version }).catch(() => undefined);
  });
}
