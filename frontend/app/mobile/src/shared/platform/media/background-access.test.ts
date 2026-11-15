import { beforeEach, expect, it, vi } from 'vitest';
const native = vi.hoisted(() => ({
  query: vi.fn(),
  request: vi.fn(),
  remove: vi.fn(),
  resume: undefined as undefined | ((state: string) => void),
}));
vi.mock('react-native', () => ({
  NativeModules: {
    VoiceListening: { isBatteryOptimizationIgnored: native.query, requestBatteryOptimizationExemption: native.request },
  },
  AppState: {
    currentState: 'active',
    addEventListener: (_: string, listener: typeof native.resume) => {
      native.resume = listener;
      return { remove: native.remove };
    },
  },
}));
import { createVoiceBackgroundAccess } from './background-access';
beforeEach(() => {
  vi.resetAllMocks();
  native.query.mockResolvedValue(false);
});

it('does not treat opening or denying the system prompt as a grant', async () => {
  const access = createVoiceBackgroundAccess(vi.fn(), vi.fn());
  await access.request();
  expect(native.request).toHaveBeenCalledOnce();
  expect(access.getState()).toBe('required');
  expect(await access.check()).toBe(false);
  access.dispose();
});

it('rechecks actual permission on resume and reports revocation', async () => {
  const revoked = vi.fn();
  const access = createVoiceBackgroundAccess(revoked, vi.fn());
  native.query.mockResolvedValue(true);
  await access.check();
  expect(access.getState()).toBe('allowed');
  native.query.mockResolvedValue(false);
  native.resume?.('active');
  await vi.waitFor(() => expect(access.getState()).toBe('required'));
  expect(revoked).toHaveBeenCalledOnce();
  access.dispose();
  expect(native.remove).toHaveBeenCalledOnce();
});

it('fails closed when Android permission state cannot be read', async () => {
  const revoked = vi.fn();
  const access = createVoiceBackgroundAccess(revoked, vi.fn());
  native.query.mockRejectedValue(new Error('unavailable'));
  await expect(access.check()).rejects.toThrow('unavailable');
  expect(access.getState()).toBe('unavailable');
  expect(revoked).toHaveBeenCalledOnce();
  access.dispose();
});

it('shares concurrent checks and ignores results after disposal', async () => {
  let finish!: (value: boolean) => void;
  native.query.mockReturnValue(
    new Promise<boolean>((resolve) => {
      finish = resolve;
    }),
  );
  const access = createVoiceBackgroundAccess(vi.fn(), vi.fn());
  const first = access.check();
  const second = access.check();
  expect(first).toBe(second);
  expect(native.query).toHaveBeenCalledOnce();
  access.dispose();
  finish(true);
  expect(await first).toBe(false);
  expect(access.getState()).toBe('checking');
});
