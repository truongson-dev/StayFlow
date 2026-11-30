import { beforeEach, describe, expect, it, vi } from 'vitest';
const sdk = vi.hoisted(() => ({
  handler: vi.fn(),
  receive: vi.fn(),
  response: vi.fn(),
  last: vi.fn(),
  clear: vi.fn(),
  removeReceived: vi.fn(),
  removeResponse: vi.fn(),
}));
vi.mock('expo-notifications', () => ({
  setNotificationHandler: sdk.handler,
  addNotificationReceivedListener: sdk.receive,
  addNotificationResponseReceivedListener: sdk.response,
  getLastNotificationResponseAsync: sdk.last,
  clearLastNotificationResponseAsync: sdk.clear,
}));
import { subscribeNativeNotifications } from './interactions';
const response = {
  actionIdentifier: 'default',
  notification: { request: { identifier: 'message', content: { data: { staffId: 'staff' } } } },
};
beforeEach(() => {
  vi.resetAllMocks();
  sdk.receive.mockReturnValue({ remove: sdk.removeReceived });
  sdk.response.mockReturnValue({ remove: sdk.removeResponse });
  sdk.last.mockResolvedValue(null);
  sdk.clear.mockResolvedValue(undefined);
});
describe('native notification lifecycle', () => {
  it('handles cold and warm response once and clears retained cold response', async () => {
    sdk.last.mockResolvedValue(response);
    const onResponse = vi.fn().mockResolvedValue(undefined);
    const dispose = subscribeNativeNotifications({
      canPresent: () => true,
      onReceived: vi.fn(),
      onResponse,
      onError: vi.fn(),
    });
    await Promise.resolve();
    sdk.response.mock.calls[0]![0](response);
    expect(onResponse).toHaveBeenCalledExactlyOnceWith({ staffId: 'staff' });
    expect(sdk.clear).toHaveBeenCalledOnce();
    dispose();
    expect(sdk.removeReceived).toHaveBeenCalledOnce();
    expect(sdk.removeResponse).toHaveBeenCalledOnce();
  });
  it('delegates foreground authorization and suppresses presentation after logout', async () => {
    let permitted = false;
    const dispose = subscribeNativeNotifications({
      canPresent: () => permitted,
      onReceived: vi.fn(),
      onResponse: vi.fn(),
      onError: vi.fn(),
    });
    const handle = sdk.handler.mock.calls[0]![0].handleNotification;
    expect((await handle(response.notification)).shouldShowBanner).toBe(false);
    permitted = true;
    expect((await handle(response.notification)).shouldShowBanner).toBe(true);
    dispose();
    expect((await handle(response.notification)).shouldShowBanner).toBe(false);
  });
  it('ignores late cold response after lifecycle disposal', async () => {
    let resolve!: (value: typeof response) => void;
    sdk.last.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const onResponse = vi.fn();
    const dispose = subscribeNativeNotifications({
      canPresent: () => true,
      onReceived: vi.fn(),
      onResponse,
      onError: vi.fn(),
    });
    dispose();
    resolve(response);
    await Promise.resolve();
    expect(onResponse).not.toHaveBeenCalled();
    expect(sdk.clear).not.toHaveBeenCalled();
  });
});
