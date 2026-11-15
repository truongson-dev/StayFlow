import { AppState, NativeModules } from 'react-native';
import type { VoiceBackgroundAccessPort } from '@repo/shared/platform';

type BatteryModule = {
  isBatteryOptimizationIgnored(): Promise<boolean>;
  requestBatteryOptimizationExemption(): Promise<void>;
};

/** Read actual Android state; opening the system dialog never implies permission was granted. */
export function createVoiceBackgroundAccess(
  onRevoked: () => void,
  onError: (error: unknown) => void,
): VoiceBackgroundAccessPort {
  let state: ReturnType<VoiceBackgroundAccessPort['getState']> = 'checking';
  let disposed = false;
  let revision = 0;
  let pending: Promise<boolean> | undefined;
  const listeners = new Set<() => void>();
  function update(next: typeof state) {
    if (disposed || state === next) return;
    state = next;
    listeners.forEach((listener) => listener());
  }
  async function read() {
    const epoch = ++revision;
    try {
      const module = NativeModules.VoiceListening as BatteryModule | undefined;
      if (!module) throw new Error('Voice background access is unavailable');
      const allowed = await module.isBatteryOptimizationIgnored();
      if (disposed || epoch !== revision) return false;
      update(allowed ? 'allowed' : 'required');
      if (!allowed) onRevoked();
      return allowed;
    } catch (error) {
      if (!disposed && epoch === revision) {
        update('unavailable');
        onRevoked();
      }
      throw error;
    }
  }
  function check() {
    if (!pending)
      pending = read().finally(() => {
        pending = undefined;
      });
    return pending;
  }
  const subscription = AppState.addEventListener('change', (next) => {
    if (next === 'active') void check().catch(onError);
  });
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    check,
    async request() {
      if (disposed) return;
      const module = NativeModules.VoiceListening as BatteryModule | undefined;
      if (!module || AppState.currentState !== 'active') throw new Error('Open the app to allow background voice');
      await module.requestBatteryOptimizationExemption();
      await check();
    },
    dispose() {
      disposed = true;
      ++revision;
      listeners.clear();
      subscription.remove();
    },
  };
}
