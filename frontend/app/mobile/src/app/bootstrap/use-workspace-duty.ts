import { useCallback, useEffect, useRef, useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import type { Identity } from '@repo/entities/session';
import type { MyAccess } from '@repo/entities/access';
import { ApiRequestError, apiErrorCode } from '@repo/shared/api';
import { AppState } from 'react-native';
import { staffKeys, workShiftRemainingMs, type CurrentWorkShiftView } from '@repo/entities/staff';
import type { PlatformRuntime } from '../providers/platform-runtime';

/** Reconcile a server duty rejection without treating unrelated forbidden requests as shift expiry. */
export function useWorkShiftRejection(
  runtime: Pick<PlatformRuntime, 'queryClient' | 'getSessionScope'>,
  scope: string,
  accommodationId: string,
  refreshShift: () => Promise<{ isSuccess: boolean }>,
) {
  const [rejection, setRejection] = useState<{ scope: string; accommodationId: string } | null>(null);
  const clear = useCallback(() => setRejection(null), []);
  const reject = useCallback(() => {
    if (runtime.getSessionScope() !== scope) return;
    setRejection((previous) =>
      previous?.scope === scope && previous.accommodationId === accommodationId ? previous : { scope, accommodationId },
    );
  }, [runtime, scope, accommodationId]);
  useEffect(() => {
    const handle = (key: readonly unknown[] | undefined, error: unknown) => {
      // Unkeyed mutations cannot be attributed to this workspace safely.
      if (key?.[1] === scope && key?.[2] === accommodationId && apiErrorCode(error) === 'WORK_SHIFT_REQUIRED') reject();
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
      unsubscribeQueries();
      unsubscribeMutations();
    };
  }, [runtime, scope, accommodationId, reject]);
  useEffect(() => {
    if (rejection?.scope !== scope || rejection.accommodationId !== accommodationId) return;
    let active = true;
    void refreshShift()
      .then((result) => {
        if (active && runtime.getSessionScope() === scope && result.isSuccess) clear();
      })
      .catch(() => {
        // Keep the authoritative rejection while reconciliation is unavailable; the gate owns retry feedback.
      });
    return () => {
      active = false;
    };
  }, [runtime, scope, accommodationId, rejection, refreshShift, clear]);
  return { rejected: rejection?.scope === scope && rejection.accommodationId === accommodationId, clear, reject };
}

/** Resume admission requires a successful read that began in the current foreground visit. */
export function isWorkspaceDutyVerified(input: {
  isSuccess: boolean;
  onDuty: boolean;
  rejected: boolean;
  readStartedAt: number | undefined;
  requiredReadStartedAt: number;
}): boolean {
  return (
    input.isSuccess &&
    input.onDuty &&
    !input.rejected &&
    input.readStartedAt !== undefined &&
    input.readStartedAt >= input.requiredReadStartedAt
  );
}

type AuthorityQuery<T> = Pick<UseQueryResult<T>, 'data' | 'error' | 'isSuccess' | 'isFetching'>;

/** A failed background read does not erase its snapshot; an explicit authority denial does. */
export function workspaceAuthorityAvailable(query: { data: unknown; error: unknown }): boolean {
  return (
    query.data !== undefined &&
    !(
      query.error instanceof ApiRequestError &&
      query.error.error.kind === 'http' &&
      [401, 403, 404].includes(query.error.error.status)
    )
  );
}

/** Established presentation/read access outlives a failed recheck; write admission never does. */
export function workspaceDutyAdmission(input: {
  ready: boolean;
  established: boolean;
  endingShift: boolean;
  authorityAvailable: boolean;
  rejected: boolean;
  serverOffDuty: boolean;
}) {
  const mounted =
    input.ready ||
    (input.established && !input.endingShift && input.authorityAvailable && !input.rejected && !input.serverOffDuty);
  return { mounted, checking: mounted && !input.ready };
}

/** GETs may refresh an established workspace. All writes wait for fresh duty verification. */
export function workspaceRequestAllowed(method: string, ready: boolean, mounted: boolean) {
  return ready || (method === 'GET' && mounted);
}

/** Identity/access and self-duty remain available to unlock the workspace; business reads do not. */
export function isOperationalWorkspaceQuery(key: readonly unknown[], scope: string, accommodationId: string): boolean {
  return (
    key[1] === scope &&
    key[2] === accommodationId &&
    key[0] !== 'session' &&
    !(key[0] === 'access' && key[3] === 'me') &&
    !(key[0] === 'staff' && key[3] === 'my-work-shift')
  );
}

/** Mobile separates established presentation/read lifetime from fresh foreground write admission. */
export function useWorkspaceDutyAdmission({
  runtime,
  scope,
  accommodationId,
  requiresShift,
  endingShift,
  identity,
  access,
  duty,
}: {
  runtime: Pick<PlatformRuntime, 'queryClient' | 'getSessionScope' | 'sessionStore' | 'reportError'>;
  scope: string;
  accommodationId: string;
  requiresShift: boolean;
  endingShift: boolean;
  identity: AuthorityQuery<Identity>;
  access: AuthorityQuery<MyAccess>;
  duty: CurrentWorkShiftView;
}) {
  const [dutyCheckStartedAt, setDutyCheckStartedAt] = useState(() => runtime.sessionStore.now());
  const dutyRejection = useWorkShiftRejection(runtime, scope, accommodationId, duty.refetch);
  const authorityAvailable =
    workspaceAuthorityAvailable(identity) &&
    workspaceAuthorityAvailable(access) &&
    (identity.data?.type === 'STAFF' || identity.data?.type === 'OWNER') &&
    identity.data?.id === access.data?.id &&
    identity.data?.type === access.data?.type &&
    access.data?.accommodationId === accommodationId &&
    (identity.data?.type !== 'STAFF' || identity.data.accommodationId === accommodationId);
  const workspaceReady =
    !endingShift &&
    authorityAvailable &&
    identity.isSuccess &&
    !identity.isFetching &&
    access.isSuccess &&
    !access.isFetching &&
    (!requiresShift ||
      isWorkspaceDutyVerified({
        isSuccess: duty.isSuccess,
        onDuty: duty.onDuty,
        rejected: dutyRejection.rejected,
        readStartedAt: duty.data?.readStartedAt,
        requiredReadStartedAt: dutyCheckStartedAt,
      }));
  const [, refreshDutyClock] = useState(0);
  useEffect(() => {
    if (!requiresShift || !duty.data?.shift) return;
    const remaining = duty.getRemainingMs();
    if (remaining <= 0) return;
    const timer = setTimeout(() => refreshDutyClock((value) => value + 1), remaining);
    return () => clearTimeout(timer);
  }, [requiresShift, duty.data, duty.getRemainingMs]);
  const establishedWorkspace = useRef<{ scope: string; accommodationId: string } | null>(null);
  if (workspaceReady) establishedWorkspace.current = { scope, accommodationId };
  const { mounted: workspaceMounted, checking: checkingDuty } = workspaceDutyAdmission({
    ready: workspaceReady,
    established:
      establishedWorkspace.current?.scope === scope && establishedWorkspace.current.accommodationId === accommodationId,
    endingShift,
    authorityAvailable,
    rejected: dutyRejection.rejected,
    serverOffDuty: requiresShift && duty.data?.shift === null,
  });
  if (!workspaceMounted) establishedWorkspace.current = null;
  const workspaceReadyRef = useRef(false);
  const workspaceMountedRef = useRef(false);
  workspaceReadyRef.current = workspaceReady && (!requiresShift || AppState.currentState === 'active');
  workspaceMountedRef.current = workspaceMounted;
  const isWorkspaceReady = useCallback(() => workspaceReadyRef.current, []);
  const canRequest = useCallback(
    (method: string) => workspaceRequestAllowed(method, workspaceReadyRef.current, workspaceMountedRef.current),
    [],
  );
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (!requiresShift || state !== 'active') return;
      workspaceReadyRef.current = false;
      setDutyCheckStartedAt(runtime.sessionStore.now());
      void runtime.queryClient
        .cancelQueries({ queryKey: staffKeys.myShift(scope, accommodationId) })
        .then(() => duty.refetch())
        .catch(runtime.reportError);
    });
    return () => listener.remove();
  }, [runtime, scope, accommodationId, requiresShift, duty.refetch]);
  const verifyCommunicationAccess = async () => {
    if (!workspaceMountedRef.current) throw new Error('Communication is unavailable');
    if (!requiresShift) return;
    const verificationStartedAt = runtime.sessionStore.now();
    const result = await duty.refetch();
    if (!result.isSuccess) throw result.error;
    // A concurrent foreground recheck can cancel this read and return the old cached snapshot.
    if ((result.data?.readStartedAt ?? -Infinity) < verificationStartedAt) {
      const error = new Error('Duty verification superseded');
      error.name = 'AbortError';
      throw error;
    }
    if (workShiftRemainingMs(result.data, runtime.sessionStore.now()) <= 0)
      throw new Error('An active work shift is required');
    if (!workspaceMountedRef.current || runtime.getSessionScope() !== scope)
      throw new Error('Communication is unavailable');
  };
  return {
    workspaceReady,
    workspaceMounted,
    checkingDuty,
    workspaceReadyRef,
    workspaceMountedRef,
    isWorkspaceReady,
    canRequest,
    verifyCommunicationAccess,
    dutyRejection,
    dutyCheckStartedAt,
  };
}
