import { beforeEach, describe, expect, it, vi } from 'vitest';
const native = vi.hoisted(() => ({
  channel: vi.fn(),
  permissions: vi.fn(),
  request: vi.fn(),
  token: vi.fn(),
  subscribe: vi.fn(),
  remove: vi.fn(),
  platform: { OS: 'android' },
  fcm: vi.fn(),
  iosSubscribe: vi.fn(),
  iosRemove: vi.fn(),
}));
vi.mock('react-native', () => ({ Platform: native.platform }));
vi.mock('./ios-fcm', () => ({ iosFcm: () => ({ getFcmToken: native.fcm, addListener: native.iosSubscribe }) }));
vi.mock('expo-notifications', () => ({
  setNotificationChannelAsync: native.channel,
  getPermissionsAsync: native.permissions,
  requestPermissionsAsync: native.request,
  getDevicePushTokenAsync: native.token,
  addPushTokenListener: native.subscribe,
  AndroidImportance: { HIGH: 4 },
}));
import { createNativePushToken } from './index';

beforeEach(() => {
  vi.resetAllMocks();
  native.platform.OS = 'android';
  native.permissions.mockResolvedValue({ granted: true });
  native.token.mockResolvedValue({ type: 'android', data: 'raw-fcm-token' });
  native.subscribe.mockReturnValue({ remove: native.remove });
  native.iosSubscribe.mockReturnValue({ remove: native.iosRemove });
  native.fcm.mockResolvedValue('ios-fcm-registration-token');
});

describe('native FCM token boundary', () => {
  it('creates the Android channel before permission request and returns a raw device token', async () => {
    native.permissions.mockResolvedValue({ granted: false, canAskAgain: true });
    native.request.mockResolvedValue({ granted: true });
    expect(await createNativePushToken().getToken()).toBe('raw-fcm-token');
    expect(native.channel).toHaveBeenCalledWith('staff-notifications', { name: 'Thông báo nhân viên', importance: 4 });
    expect(native.channel.mock.invocationCallOrder[0]).toBeLessThan(native.request.mock.invocationCallOrder[0]!);
  });
  it('never requests a permission the system no longer prompts for', async () => {
    native.permissions.mockResolvedValue({ granted: false, canAskAgain: false });
    await expect(createNativePushToken().getToken()).rejects.toThrow('permission');
    expect(native.request).not.toHaveBeenCalled();
    expect(native.token).not.toHaveBeenCalled();
  });
  it('rejects denied permission without asking FCM for a token', async () => {
    native.permissions.mockResolvedValue({ granted: false, canAskAgain: true });
    native.request.mockResolvedValue({ granted: false });
    await expect(createNativePushToken().getToken()).rejects.toThrow('permission');
    expect(native.token).not.toHaveBeenCalled();
  });
  it.each([
    { type: 'ios', data: 'apns' },
    { type: 'android', data: '' },
  ])('rejects unusable tokens: %o', async (token) => {
    native.token.mockResolvedValue(token);
    await expect(createNativePushToken().getToken()).rejects.toThrow('FCM');
  });
  it('forwards valid rotation tokens and removes its native subscription', () => {
    const listener = vi.fn();
    const unsubscribe = createNativePushToken().subscribe(listener);
    const receive = native.subscribe.mock.calls[0]?.[0] as (token: { type: string; data: string }) => void;
    receive({ type: 'android', data: 'rotated' });
    receive({ type: 'ios', data: 'apns' });
    receive({ type: 'android', data: '' });
    expect(listener).toHaveBeenCalledExactlyOnceWith('rotated');
    unsubscribe();
    expect(native.remove).toHaveBeenCalledOnce();
  });
  it('maps an iOS APNs token to FCM after permission and never sends the APNs token as FCM', async () => {
    native.platform.OS = 'ios';
    native.token.mockResolvedValue({ type: 'ios', data: 'abcd1234' });
    expect(await createNativePushToken().getToken()).toBe('ios-fcm-registration-token');
    expect(native.fcm).toHaveBeenCalledExactlyOnceWith('abcd1234');
    expect(native.channel).not.toHaveBeenCalled();
  });
  it('does not register iOS after notification permission is denied', async () => {
    native.platform.OS = 'ios';
    native.permissions.mockResolvedValue({ granted: false, canAskAgain: true });
    native.request.mockResolvedValue({ granted: false });
    await expect(createNativePushToken().getToken()).rejects.toThrow('permission');
    expect(native.token).not.toHaveBeenCalled();
    expect(native.fcm).not.toHaveBeenCalled();
  });
  it('maps rotated APNs tokens and removes both iOS subscriptions', async () => {
    native.platform.OS = 'ios';
    const listener = vi.fn();
    const stop = createNativePushToken().subscribe(listener);
    const apns = native.subscribe.mock.calls[0]![0];
    const fcm = native.iosSubscribe.mock.calls[0]![1];
    fcm({ token: 'first-fcm' });
    apns({ type: 'ios', data: 'rotated-apns' });
    await vi.waitFor(() => expect(listener).toHaveBeenCalledWith('ios-fcm-registration-token'));
    expect(listener).not.toHaveBeenCalledWith('rotated-apns');
    let resolve!: (value: string) => void;
    const pending = {
      promise: new Promise<string>((done) => {
        resolve = done;
      }),
      resolve: (value: string) => resolve(value),
    };
    native.fcm.mockReturnValue(pending.promise);
    apns({ type: 'ios', data: 'late-apns' });
    stop();
    pending.resolve('late-fcm');
    await pending.promise;
    await Promise.resolve();
    expect(listener).not.toHaveBeenCalledWith('late-fcm');
    expect(native.iosRemove).toHaveBeenCalledOnce();
    expect(native.remove).toHaveBeenCalledOnce();
  });
});
