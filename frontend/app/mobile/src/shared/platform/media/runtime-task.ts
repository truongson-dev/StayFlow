import { AppRegistry } from 'react-native';

let registered = false;

/** Native service owns finishTask; this task only keeps RN's SDK timers available. */
export function registerVoiceRuntimeTask() {
  if (registered) return;
  AppRegistry.registerHeadlessTask(
    'VoiceListeningRuntime',
    () => () =>
      new Promise<void>(() => {
        // No polling or JS resources. VoiceListeningService ends the native task on teardown.
      }),
  );
  registered = true;
}
