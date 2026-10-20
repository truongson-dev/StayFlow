import { useMutation } from '@tanstack/react-query';
import type { RefreshSession } from './create-refresh-session';

export function useRefreshSession(refreshSession: RefreshSession) {
  return useMutation({ mutationKey: ['refresh-session'], mutationFn: refreshSession.refresh, retry: false, gcTime: 0 });
}
