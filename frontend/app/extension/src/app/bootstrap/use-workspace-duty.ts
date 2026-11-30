import { useCallback, useEffect, useState } from 'react';
import { apiErrorCode } from '@repo/shared/api';
import { requiresStaffWorkShift, type MyAccess } from '@repo/entities/access';
import { useCurrentWorkShift } from '@repo/entities/staff';
import { useDocumentForeground } from '../../shared/platform';
import type { PlatformRuntime } from '../providers/platform-runtime';

/**
 * The staff duty that admits the workspace and its inbox; the duty clock ends the shift through `stopShift`.
 * `access` is the granted access, before the duty narrows it.
 */
export function useWorkspaceDuty({
  runtime,
  dependencies: d,
  isStaff,
  access: grantedAccess,
  stopWorkShift,
}: {
  runtime: PlatformRuntime;
  dependencies: Pick<Parameters<typeof useCurrentWorkShift>[0], 'client' | 'sessionScope' | 'accommodationId'>;
  isStaff: boolean;
  access: MyAccess;
  stopWorkShift: () => Promise<unknown>;
}) {
  const foreground = useDocumentForeground();
  const duty = useCurrentWorkShift({ ...d, now: runtime.sessionStore.now, enabled: isStaff, foreground });
  const dutyRejection = useWorkShiftRejection(runtime, d.sessionScope, d.accommodationId, duty.refetch);
  useEffect(() => {
    if (duty.isSuccess) dutyRejection.clear();
  }, [duty.isSuccess, duty.dataUpdatedAt, dutyRejection.clear]);
  const requiresShift = isStaff && Boolean(grantedAccess.requiresWorkShiftCodes?.length);
  const [endingShift, setEndingShift] = useState(false);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [shiftError, setShiftError] = useState<unknown>(null);
  const workspaceReady = !endingShift && (!requiresShift || (duty.isSuccess && duty.onDuty && !dutyRejection.rejected));
  // Inbox admission follows the staff role even when no duty-only action permissions were granted.
  const notificationsReady =
    isStaff &&
    !endingShift &&
    (!requiresStaffWorkShift(grantedAccess) || (duty.isSuccess && duty.onDuty && !dutyRejection.rejected));
  const [, refreshDutyClock] = useState(0);
  useEffect(() => {
    if (!requiresShift || !duty.data?.shift) return;
    const remaining = duty.getRemainingMs();
    if (remaining <= 0) return;
    const timer = setTimeout(() => refreshDutyClock((value) => value + 1), remaining);
    return () => clearTimeout(timer);
  }, [requiresShift, duty.data, duty.getRemainingMs]);
  const stopShift = async () => {
    setShiftError(null);
    setEndingShift(true);
    try {
      await stopWorkShift();
    } catch (error) {
      setShiftError(error);
      throw error;
    } finally {
      await duty.refetch();
      setEndingShift(false);
    }
  };
  return {
    foreground,
    duty,
    requiresShift,
    shiftOpen,
    setShiftOpen,
    shiftError,
    workspaceReady,
    notificationsReady,
    stopShift,
  };
}

/** Reconcile a server duty rejection without treating unrelated forbidden requests as shift expiry. */
export function useWorkShiftRejection(
  runtime: PlatformRuntime,
  scope: string,
  accommodationId: string,
  refreshShift: () => Promise<{ isSuccess: boolean }>,
) {
  const [rejection, setRejection] = useState<{ scope: string; accommodationId: string } | null>(null);
  const clear = useCallback(() => setRejection(null), []);
  useEffect(() => {
    let active = true;
    let refreshing = false;
    const handle = (key: readonly unknown[] | undefined, error: unknown) => {
      // Unkeyed mutations cannot be attributed to this workspace safely.
      if (
        !active ||
        refreshing ||
        runtime.getSessionScope() !== scope ||
        key?.[1] !== scope ||
        key?.[2] !== accommodationId ||
        apiErrorCode(error) !== 'WORK_SHIFT_REQUIRED'
      )
        return;
      setRejection({ scope, accommodationId });
      refreshing = true;
      void refreshShift()
        .then((result) => {
          if (active && runtime.getSessionScope() === scope && result.isSuccess) setRejection(null);
        })
        .catch(() => {
          // The duty screen owns refresh errors and retry; do not emit another toast here.
        })
        .finally(() => {
          refreshing = false;
        });
    };
    const unsubscribeQueries = runtime.queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error')
        handle(event.query.queryKey, event.query.state.error);
    });
    const unsubscribeMutations = runtime.queryClient.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error')
        handle(event.mutation.options.mutationKey, event.mutation.state.error);
    });
    return () => {
      active = false;
      unsubscribeQueries();
      unsubscribeMutations();
    };
  }, [runtime, scope, accommodationId, refreshShift]);
  return { rejected: rejection?.scope === scope && rejection.accommodationId === accommodationId, clear };
}
