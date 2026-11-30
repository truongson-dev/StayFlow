import { useMutation } from '@tanstack/react-query';
import type { PlatformRuntime } from '../providers/platform-runtime';
import { signOutFromSettings } from './settings-sign-out';
import type { WorkspaceOperations } from './use-workspace-features';

/**
 * The two ways out of the session: a plain sign-out (account load failure, hotel picker) and the Settings sign-out,
 * which also ends an open shift first.
 */
export function useWorkspaceSignOut({
  runtime,
  scope,
  operations,
  shiftOpen,
}: {
  runtime: PlatformRuntime;
  scope: string;
  operations: WorkspaceOperations | null;
  shiftOpen: boolean;
}) {
  const signOut = useMutation({ mutationFn: runtime.signOut.signOut, retry: false, gcTime: 0 });
  const settingsSignOut = useMutation({
    mutationFn: () =>
      signOutFromSettings(
        runtime.signOut.signOut,
        operations && shiftOpen
          ? async () => {
              await runtime.queryClient.cancelQueries({ predicate: (query) => query.queryKey[1] === scope });
              await operations.stopWorkShift();
            }
          : undefined,
      ),
    retry: false,
    gcTime: 0,
  });
  return { signOut, settingsSignOut };
}
