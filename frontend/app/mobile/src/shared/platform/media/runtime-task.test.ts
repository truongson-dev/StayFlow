import { describe, expect, it, vi } from 'vitest';

const register = vi.hoisted(() => vi.fn());
vi.mock('react-native', () => ({ AppRegistry: { registerHeadlessTask: register } }));
import { registerVoiceRuntimeTask } from './runtime-task';

describe('voice SDK headless task registration', () => {
  it('registers once and leaves task completion to the native service without JS timers', async () => {
    vi.useFakeTimers();
    try {
      registerVoiceRuntimeTask();
      registerVoiceRuntimeTask();
      expect(register).toHaveBeenCalledOnce();
      expect(register.mock.calls[0]?.[0]).toBe('VoiceListeningRuntime');
      const provider = register.mock.calls[0]?.[1] as () => () => Promise<void>;
      let finished = false;
      void provider()().then(() => {
        finished = true;
      });
      await Promise.resolve();
      expect(finished).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
