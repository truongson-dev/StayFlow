import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { NotificationTarget } from '@repo/entities/notification';
import type { PlatformRuntime } from '../providers/platform-runtime';
import { isOperationalWorkspaceQuery } from './use-workspace-duty';
import type { Screen } from './workspace-screen';

/**
 * Follows workspace admission. Losing it cancels operational reads, closes the overlays and returns to Home (Settings
 * stays open); regaining it refreshes those reads and opens a notification tapped while it was closed.
 */
export function useWorkspaceAdmissionSync({
  runtime,
  scope,
  accommodationId,
  workspaceReady,
  workspaceMounted,
  endingShift,
  pendingNotification,
  openNotificationTarget,
  closeOverlays,
  setScreens,
}: {
  runtime: PlatformRuntime;
  scope: string;
  accommodationId: string;
  workspaceReady: boolean;
  workspaceMounted: boolean;
  endingShift: boolean;
  pendingNotification: RefObject<NotificationTarget | null>;
  openNotificationTarget: (target: NotificationTarget) => Promise<void>;
  closeOverlays: () => void;
  setScreens: Dispatch<SetStateAction<Screen[]>>;
}) {
  useEffect(() => {
    if (!workspaceMounted) {
      void runtime.queryClient.cancelQueries({
        predicate: (query) => isOperationalWorkspaceQuery(query.queryKey, scope, accommodationId),
      });
      closeOverlays();
      if (!endingShift && !workspaceMounted)
        setScreens((previous) => (previous.at(-1)?.name === 'settings' ? previous : [{ name: 'home' }]));
      return;
    }
    void runtime.queryClient.invalidateQueries({
      predicate: (query) => isOperationalWorkspaceQuery(query.queryKey, scope, accommodationId),
    });
    const target = pendingNotification.current;
    pendingNotification.current = null;
    if (target) void openNotificationTarget(target).catch(runtime.reportError);
  }, [workspaceReady, workspaceMounted, endingShift]);
}
