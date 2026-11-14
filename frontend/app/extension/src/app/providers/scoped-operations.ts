import type { MutationOptions } from '@tanstack/react-query';
import { createConfigureBusinessPolicyFeature } from '@repo/features/configure-business-policy';
import { createConfigureSystemFlagFeature } from '@repo/features/configure-system-flag';
import { sessionKeys } from '@repo/entities/session';
import type { Identity } from '@repo/entities/session';
import type { CoordinatedStoragePort, MultipartPort, StoragePort } from '@repo/shared/platform';
import { createCheckInProcess } from '@repo/features/check-in-process';
import { createProcessStepClient } from '@repo/features/record-process-step';
import { stopWorkShiftMutationOptions } from '@repo/features/stop-work-shift';
import { updateStaffProfileMutationOptions, type UpdateStaffProfileInput } from '@repo/features/update-staff-profile';
import type { AppRuntime } from './runtime';

/** Where the BPMN steps of this context wait for the network, and when it is back. */
export interface ProcessStepPlatform {
  storage: StoragePort | CoordinatedStoragePort;
  /** Calls `online` whenever the network comes back; returns its cancel. */
  subscribeOnline: (online: () => void) => () => void;
}

/** One accommodation context; dispose it when navigation chooses another context. */
export function createScopedOperations(
  runtime: AppRuntime,
  accommodationId: string,
  multipart: MultipartPort,
  steps: ProcessStepPlatform,
) {
  const sessionScope = runtime.getSessionScope();
  if (runtime.isTransitioning || runtime.resources.cleaning) throw new Error('Session transition is in progress');
  if (!sessionScope) throw new Error('A session is required');
  let disposed = false;
  const proofResets = new Set<() => void>();
  const getSessionScope = () => (disposed ? null : runtime.getSessionScope());
  const client = runtime.createScopedClient(sessionScope, () => !disposed);
  const getContext = () => {
    if (getSessionScope() !== sessionScope) return null;
    const identity = runtime.queryClient.getQueryData<Identity>(sessionKeys.identity(sessionScope));
    if (!identity) return null;
    return { sessionScope, accommodationId, actorId: identity.id, actorType: identity.type };
  };
  const dependencies = {
    client,
    queryClient: runtime.queryClient,
    sessionScope,
    accommodationId,
    multipart,
    getSessionScope,
    getScope: getSessionScope,
  };
  const stepClient = createProcessStepClient({
    client,
    storage: steps.storage,
    scope: sessionScope,
    onError: runtime.reportError,
  });
  const checkInProcess = createCheckInProcess({ accommodationId, port: stepClient, onError: runtime.reportError });
  // Steps that waited for the network when the last window closed go out now, and again whenever it is back.
  void stepClient.flush();
  const unsubscribeOnline = steps.subscribeOnline(() => void stepClient.flush());
  function track<T extends { reset(): void }>(feature: T): T {
    if (disposed) throw new Error('Operation context is disposed');
    proofResets.add(feature.reset);
    return feature;
  }
  const resetProofs = () => {
    for (const reset of proofResets) reset();
  };
  const unregisterProofs = runtime.resources.register({ kind: 'workflow', stop: resetProofs, dispose });
  const unsubscribeSession = runtime.sessionStore.subscribe((state, previous) => {
    if (state.scopeId !== previous.scopeId) dispose();
  });
  function dispose() {
    disposed = true;
    resetProofs();
    proofResets.clear();
    unregisterProofs();
    unsubscribeSession();
    unsubscribeOnline();
    stepClient.dispose();
  }
  const onSessionRevoked = runtime.clearLocalSession;
  function execute<TData, TVariables>(options: MutationOptions<TData, Error, TVariables>, variables: TVariables) {
    return runtime.queryClient.getMutationCache().build(runtime.queryClient, options).execute(variables);
  }
  return {
    dependencies,
    checkInProcess,
    configureBusinessPolicy: () => track(createConfigureBusinessPolicyFeature(dependencies)),
    configureSystemFlag: () => track(createConfigureSystemFlagFeature(dependencies)),
    async stopWorkShift() {
      if (runtime.sessionStore.accessRemainingMs() < 30000) await runtime.refreshSession.refresh();
      return runtime.transition('stop-work-shift', () =>
        runtime.beforeDutyEnds(() =>
          execute(
            stopWorkShiftMutationOptions({
              ...dependencies,
              client: runtime.createScopedClient(
                sessionScope,
                () => !disposed,
                () => runtime.activeTransition === 'stop-work-shift',
              ),
              onShiftEnded: () => undefined,
            }),
            undefined,
          ),
        ),
      );
    },
    updateStaffProfile(input: UpdateStaffProfileInput) {
      const context = getContext();
      if (!context) return Promise.reject(new Error('Current identity is required'));
      const identity = runtime.queryClient.getQueryData<Identity>(sessionKeys.identity(sessionScope))!;
      const actorStaffId = context.actorType === 'STAFF' ? context.actorId : null;
      const actorEmail = identity.email;
      const perform = () =>
        execute(
          updateStaffProfileMutationOptions({
            ...dependencies,
            client: runtime.createScopedClient(
              sessionScope,
              () => !disposed,
              () => runtime.activeTransition === 'update-self-email',
            ),
            actorStaffId,
            actorEmail,
            onSessionRevoked,
          }),
          input,
        );
      return input.staffId === actorStaffId && input.email.trim().toLowerCase() !== actorEmail?.trim().toLowerCase()
        ? runtime.transition('update-self-email', () => runtime.beforeSessionEnds(perform))
        : perform();
    },
    dispose,
  };
}
