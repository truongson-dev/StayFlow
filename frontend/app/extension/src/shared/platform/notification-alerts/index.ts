export { installNotificationAudio } from './audio';
import { browser } from 'wxt/browser';

const soundKey = 'stayflow.notification.sound.v1';
export const notificationAlarm = 'stayflow.notification.reconcile';
/** Browser SDK ownership only; recipient checks and notification selection belong to App. */
export function createBrowserNotificationAlerts() {
  let creatingAudio: Promise<void> | null = null;
  return {
    async soundEnabled() {
      return (await browser.storage.local.get(soundKey))[soundKey] !== false;
    },
    async setSoundEnabled(enabled: boolean) {
      await browser.storage.local.set({ [soundKey]: enabled });
    },
    async playSound() {
      if (!creatingAudio)
        creatingAudio = (async () => {
          if (!(await browser.offscreen.hasDocument()))
            await browser.offscreen.createDocument({
              url: 'notification-audio.html',
              reasons: ['AUDIO_PLAYBACK'],
              justification: 'Play a short alert for a new staff notification or sound preview.',
            });
        })().finally(() => {
          creatingAudio = null;
        });
      await creatingAudio;
      const result = (await browser.runtime.sendMessage({ type: 'NOTIFICATION_PLAY_AUDIO' })) as
        { ok?: boolean } | undefined;
      if (!result?.ok) throw new Error('Không phát được âm thanh thông báo');
    },
    async show(id: string, title: string, message: string, iconUrl: string) {
      await browser.notifications.create(id, { type: 'basic', iconUrl, title, message, silent: true });
    },
    async clear(id: string) {
      await browser.notifications.clear(id);
    },
    async badge(count: number) {
      await browser.action.setBadgeText({ text: count > 0 ? (count > 99 ? '99+' : String(count)) : '' });
    },
    async schedule() {
      await browser.alarms.create(notificationAlarm, { periodInMinutes: 0.5 });
    },
    async broadcast(message: unknown) {
      await browser.runtime.sendMessage(message).catch(() => undefined);
    },
  };
}

export function requestNotificationWorker(message: Record<string, unknown>): Promise<unknown> {
  return browser.runtime.sendMessage(message);
}
export function subscribeNotificationWorker(listener: (message: unknown) => void) {
  const receive = (message: unknown, sender: { id?: string; url?: string }) => {
    if (sender.id === browser.runtime.id && (!sender.url || sender.url.startsWith(browser.runtime.getURL('/'))))
      listener(message);
  };
  browser.runtime.onMessage.addListener(receive);
  return () => browser.runtime.onMessage.removeListener(receive);
}

export function installNotificationWorkerEvents(handlers: {
  wake(): void;
  onError?(error: unknown): void;
  request(message: Record<string, unknown>): Promise<unknown>;
  clicked(id: string): Promise<boolean>;
}) {
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === notificationAlarm) handlers.wake();
  });
  browser.runtime.onStartup.addListener(handlers.wake);
  browser.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    if (
      sender.id !== browser.runtime.id ||
      !sender.url?.startsWith(browser.runtime.getURL('/')) ||
      !message ||
      typeof message !== 'object' ||
      !('type' in message) ||
      typeof message.type !== 'string' ||
      ![
        'NOTIFICATION_WAKE',
        'NOTIFICATION_SETTINGS',
        'NOTIFICATION_SOUND',
        'NOTIFICATION_TEST',
        'NOTIFICATION_PENDING',
        'NOTIFICATION_ACK',
      ].includes(message.type)
    )
      return;
    void handlers
      .request(message as Record<string, unknown>)
      .then(reply, (error) =>
        reply({ ok: false, error: error instanceof Error ? error.message : 'Không kết nối được thông báo' }),
      );
    return true;
  });
  browser.notifications.onClicked.addListener((id) => {
    if (!id.startsWith('stayflow.notification.')) return;
    // A standalone extension window is a reliable cold/warm target, without depending on sidePanel gesture propagation.
    void handlers
      .clicked(id)
      .then(async (valid) => {
        if (valid)
          await browser.windows.create({
            url: browser.runtime.getURL('/auth-window.html'),
            type: 'popup',
            width: 477,
            height: 855,
          });
      })
      .catch((error) => handlers.onError?.(error));
  });
}
