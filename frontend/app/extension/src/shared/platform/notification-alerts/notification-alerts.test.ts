import { beforeEach, expect, it, vi } from 'vitest';
const api = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  hasDocument: vi.fn(),
  createDocument: vi.fn(),
  sendMessage: vi.fn(),
  createNotification: vi.fn(),
  clearNotification: vi.fn(),
  badge: vi.fn(),
  alarm: vi.fn(),
  onAlarm: vi.fn(),
  onStartup: vi.fn(),
  onMessage: vi.fn(),
  onClick: vi.fn(),
  window: vi.fn(),
}));
vi.mock('wxt/browser', () => ({
  browser: {
    storage: { local: { get: api.get, set: api.set } },
    offscreen: { hasDocument: api.hasDocument, createDocument: api.createDocument },
    runtime: {
      id: 'extension',
      getURL: (path: string) => `chrome-extension://extension${path}`,
      sendMessage: api.sendMessage,
      onStartup: { addListener: api.onStartup },
      onMessage: { addListener: api.onMessage },
    },
    notifications: {
      create: api.createNotification,
      clear: api.clearNotification,
      onClicked: { addListener: api.onClick },
    },
    action: { setBadgeText: api.badge },
    alarms: { create: api.alarm, onAlarm: { addListener: api.onAlarm } },
    windows: { create: api.window },
  },
}));
import { createBrowserNotificationAlerts, installNotificationWorkerEvents, notificationAlarm } from './index';
beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockResolvedValue({});
  api.sendMessage.mockResolvedValue({ ok: true });
});
it('creates one offscreen document for concurrent previews and uses AUDIO_PLAYBACK only', async () => {
  let finish!: () => void;
  api.hasDocument.mockResolvedValue(false);
  api.createDocument.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const platform = createBrowserNotificationAlerts();
  const one = platform.playSound();
  const two = platform.playSound();
  await vi.waitFor(() => expect(api.createDocument).toHaveBeenCalledTimes(1));
  finish();
  await Promise.all([one, two]);
  expect(api.createDocument.mock.calls[0]![0].reasons).toEqual(['AUDIO_PLAYBACK']);
});
it('persists sound locally, disables OS default sound and caps the badge display', async () => {
  const platform = createBrowserNotificationAlerts();
  expect(await platform.soundEnabled()).toBe(true);
  api.get.mockResolvedValue({ 'stayflow.notification.sound.v1': false });
  expect(await platform.soundEnabled()).toBe(false);
  await platform.setSoundEnabled(true);
  expect(api.set).toHaveBeenCalledWith({ 'stayflow.notification.sound.v1': true });
  await platform.show('n', 'Title', 'Body', 'data:image/png;base64,icon');
  expect(api.createNotification).toHaveBeenCalledWith('n', expect.objectContaining({ silent: true }));
  await platform.badge(150);
  expect(api.badge).toHaveBeenLastCalledWith({ text: '99+' });
  await platform.badge(0);
  expect(api.badge).toHaveBeenLastCalledWith({ text: '' });
});
it('accepts control requests only from trusted extension documents and wakes for its alarm', async () => {
  const handlers = { wake: vi.fn(), request: vi.fn().mockResolvedValue({ ok: true }), clicked: vi.fn() };
  installNotificationWorkerEvents(handlers);
  const receive = api.onMessage.mock.calls[0]![0];
  const reply = vi.fn();
  receive({ type: 'NOTIFICATION_TEST' }, { id: 'extension', url: 'https://pms.test' }, reply);
  receive({ type: 'NOTIFICATION_TEST' }, { id: 'foreign', url: 'chrome-extension://extension/sidepanel.html' }, reply);
  expect(handlers.request).not.toHaveBeenCalled();
  receive(
    { type: 'NOTIFICATION_TEST' },
    { id: 'extension', url: 'chrome-extension://extension/sidepanel.html' },
    reply,
  );
  await vi.waitFor(() => expect(reply).toHaveBeenCalledWith({ ok: true }));
  const alarm = api.onAlarm.mock.calls[0]![0];
  alarm({ name: 'other' });
  expect(handlers.wake).not.toHaveBeenCalled();
  alarm({ name: notificationAlarm });
  expect(handlers.wake).toHaveBeenCalledOnce();
});
it('opens the authenticated application only after the click target is accepted', async () => {
  const handlers = { wake: vi.fn(), request: vi.fn(), clicked: vi.fn().mockResolvedValue(false) };
  installNotificationWorkerEvents(handlers);
  const clicked = api.onClick.mock.calls[0]![0];
  clicked('other');
  expect(handlers.clicked).not.toHaveBeenCalled();
  clicked('stayflow.notification.old');
  await Promise.resolve();
  expect(api.window).not.toHaveBeenCalled();
  handlers.clicked.mockResolvedValue(true);
  clicked('stayflow.notification.current');
  await vi.waitFor(() =>
    expect(api.window).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'chrome-extension://extension/auth-window.html' }),
    ),
  );
});
