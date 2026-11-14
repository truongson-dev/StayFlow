import { expect, it, vi } from 'vitest';
const clock = vi.hoisted(() => vi.fn());
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  NativeModules: { VoiceListening: { elapsedRealtime: clock } },
}));
import { nativeMonotonicNow } from './clock';
it('uses Android elapsed time and fails closed instead of falling back to wall time', () => {
  clock.mockReturnValue(123_456);
  expect(nativeMonotonicNow()).toBe(123_456);
  clock.mockReturnValue(undefined);
  expect(nativeMonotonicNow).toThrow('unavailable');
});
