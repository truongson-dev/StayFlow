import { afterEach, expect, it, vi } from 'vitest';
import { enableGuestPush, GuestPushPermissionDeclined } from './guest-web-push';

afterEach(() => vi.unstubAllGlobals());

it.each(['denied', 'default'])(
  'treats %s as a permission decision without creating a subscription',
  async (permission) => {
    const register = vi.fn();
    const notification = { permission: 'default', requestPermission: vi.fn(async () => permission) };
    vi.stubGlobal('window', { isSecureContext: true, PushManager: {}, Notification: notification });
    vi.stubGlobal('Notification', notification);
    vi.stubGlobal('navigator', { serviceWorker: { register } });
    await expect(enableGuestPush('unused')).rejects.toBeInstanceOf(GuestPushPermissionDeclined);
    expect(register).not.toHaveBeenCalled();
  },
);

it('preserves actual browser registration errors as failures', async () => {
  const failure = new Error('Registration failed');
  const notification = { permission: 'granted', requestPermission: vi.fn(async () => 'granted') };
  vi.stubGlobal('window', { isSecureContext: true, PushManager: {}, Notification: notification });
  vi.stubGlobal('Notification', notification);
  vi.stubGlobal('navigator', {
    serviceWorker: {
      register: vi.fn(async () => {
        throw failure;
      }),
    },
  });
  await expect(enableGuestPush('unused')).rejects.toBe(failure);
  expect(notification.requestPermission).not.toHaveBeenCalled();
});
