import type { Message } from '@repo/shared/i18n';
import { ProcessListPage, ProcessMapPage } from '../../pages/process-map';
import type { WorkspaceDependencies, WorkspaceText } from './workspace-context';
import type { Screen } from './workspace-screen';

/** The operational process list and one process map with its live activity. */
export function ProcessScreens({
  screen,
  dependencies,
  canMonitorProcess,
  activityError,
  message,
  open,
}: {
  screen: Screen;
  dependencies: WorkspaceDependencies;
  canMonitorProcess: boolean;
  activityError: Message | null;
  message: WorkspaceText['message'];
  open: (next: Screen) => void;
}) {
  return (
    <>
      {screen.name === 'process-maps' && canMonitorProcess && (
        <ProcessListPage
          dependencies={dependencies}
          onOpen={(process) => open({ name: 'process-map', processId: process.processId })}
        />
      )}
      {screen.name === 'process-map' && canMonitorProcess && (
        <ProcessMapPage
          key={screen.processId}
          dependencies={dependencies}
          processId={screen.processId}
          streamError={activityError && message(activityError)}
        />
      )}
    </>
  );
}
