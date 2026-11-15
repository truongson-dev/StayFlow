import { NativeModules, Platform } from 'react-native';
import { monotonicNow } from '@repo/shared/lib';

/** Android elapsedRealtime advances through deep sleep and ignores wall-clock changes. */
export function nativeMonotonicNow(): number {
  if (Platform.OS !== 'android') return monotonicNow();
  const value: unknown = NativeModules.VoiceListening?.elapsedRealtime?.();
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Native monotonic clock is unavailable');
  return value;
}
