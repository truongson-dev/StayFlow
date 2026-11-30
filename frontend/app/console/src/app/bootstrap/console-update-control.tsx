import { useSyncExternalStore } from 'react';
import { AppUpdatePrompt } from '@di/ui';
import { useConsoleRuntime } from '../providers';
import type { ConsoleRuntime } from '../providers/runtime';

/** The header prompt to reload into a newer Console deployment. */
export function ConsoleUpdateControl() {
  const runtime = useConsoleRuntime();
  return runtime ? <ConnectedUpdateControl runtime={runtime} /> : null;
}
function ConnectedUpdateControl({ runtime }: { runtime: ConsoleRuntime }) {
  const state = useSyncExternalStore(runtime.updates.subscribe, runtime.updates.getSnapshot);
  // The Console port only reports a newer deployment, which a reload installs.
  return state.notice?.action === 'reload' ? (
    <AppUpdatePrompt
      action="reload"
      version={state.notice.version}
      notes={state.notice.notes}
      busy={state.applying}
      error={state.error}
      onApply={() => void runtime.updates.apply()}
      onOpen={runtime.updates.clearError}
    />
  ) : null;
}
