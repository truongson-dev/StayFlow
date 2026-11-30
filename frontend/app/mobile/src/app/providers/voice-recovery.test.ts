import { afterEach, expect, it, vi } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { VoiceTeardownError } from '@repo/shared/platform';
import { createVoiceRecovery } from './voice-recovery';

afterEach(() => vi.useRealTimers());

it('retries a transient recovery once per interval and stops once connected', async () => {
  vi.useFakeTimers();
  const reconnect = vi
    .fn()
    .mockRejectedValueOnce(new ApiRequestError({ kind: 'network', message: 'offline' }))
    .mockResolvedValue(undefined);
  const stop = vi.fn(async () => {});
  const recovery = createVoiceRecovery({ reconnect, stop, current: () => true, onError: vi.fn() });
  recovery.start();
  recovery.start();
  await vi.advanceTimersByTimeAsync(2999);
  expect(reconnect).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(reconnect).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(reconnect).toHaveBeenCalledTimes(2);
  expect(stop).not.toHaveBeenCalled();
});

it.each([
  new ApiRequestError({ kind: 'http', status: 403, message: 'Voice access denied' }),
  new VoiceTeardownError(['MEDIA_DISCONNECT'], 'Local teardown failed'),
])('ends recovery with the existing ended-session feedback on permanent failure: %s', async (error) => {
  vi.useFakeTimers();
  const reconnect = vi.fn().mockRejectedValue(error);
  const stop = vi.fn(async () => {});
  const onError = vi.fn();
  createVoiceRecovery({ reconnect, stop, current: () => true, onError }).start();
  await vi.advanceTimersByTimeAsync(30_000);
  expect(reconnect).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledOnce();
  expect(onError).toHaveBeenCalledExactlyOnceWith(error);
});

it('cancels a pending retry on leave or disposal', async () => {
  vi.useFakeTimers();
  const reconnect = vi.fn().mockRejectedValue(new ApiRequestError({ kind: 'network', message: 'offline' }));
  const recovery = createVoiceRecovery({ reconnect, stop: vi.fn(), current: () => true, onError: vi.fn() });
  recovery.start();
  await vi.advanceTimersByTimeAsync(0);
  recovery.stop();
  await vi.advanceTimersByTimeAsync(30_000);
  expect(reconnect).toHaveBeenCalledOnce();
});
