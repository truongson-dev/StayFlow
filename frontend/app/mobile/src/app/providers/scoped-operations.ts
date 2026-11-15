import type { MutationOptions } from '@tanstack/react-query';
import { createConfigureFloor } from '@repo/features/configure-floor';
import { createConfigureRoomType } from '@repo/features/configure-room-type';
import { createConfigureRoomStatus } from '@repo/features/configure-room-status';
import { createConfigureRoom } from '@repo/features/configure-room';
import { createChangeAccommodationAvailability } from '@repo/features/change-accommodation-availability';
import { createConfigureBusinessPolicyFeature } from '@repo/features/configure-business-policy';
import { createConfigureSystemFlagFeature } from '@repo/features/configure-system-flag';
import { createCreateStaffFeature } from '@repo/features/create-staff';
import { sessionKeys } from '@repo/entities/session';
import { staffKeys } from '@repo/entities/staff';
import type { Identity } from '@repo/entities/session';
import type { MultipartPort } from '@repo/shared/platform';
import { createGrantPermissions } from '@repo/features/grant-permissions';
import { createRevokePermissions } from '@repo/features/revoke-permissions';
import { createApplyStaffRoles } from '@repo/features/apply-staff-roles';
import { createSetStaffDelegations } from '@repo/features/set-staff-delegations';
import { stopWorkShiftMutationOptions } from '@repo/features/stop-work-shift';
import { extendWorkShiftMutationOptions, type ExtendWorkShiftInput } from '@repo/features/extend-work-shift';
import { changeStaffStatusMutationOptions } from '@repo/features/change-staff-status';
import type { AppRuntime } from './runtime';

/** One accommodation context; dispose it when navigation chooses another context. */
export function createScopedOperations(
  runtime: AppRuntime,
  accommodationId: string,
  multipart: MultipartPort,
  isActive: (method: string) => boolean = () => true,
) {
  const sessionScope = runtime.getSessionScope();
  if (runtime.isTransitioning || runtime.resources.cleaning) throw new Error('Session transition is in progress');
  if (!sessionScope) throw new Error('A session is required');
  let disposed = false;
  let suspended = false;
  const proofResets = new Set<() => void>();
  const getSessionScope = () => (disposed ? null : runtime.getSessionScope());
  const client = runtime.createScopedClient(sessionScope, (method) => !disposed && !suspended && isActive(method));
  const controlClient = runtime.createScopedClient(sessionScope, (method) => !disposed && isActive(method));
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
  const onOwnAccessChanged = async () => {
    await runtime.resources.cleanup();
    // Any private read can have become unauthorized; refetch under the new grants.
    await runtime.queryClient.cancelQueries();
    await runtime.queryClient.invalidateQueries();
  };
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
  }
  const onSessionRevoked = runtime.clearLocalSession;
  function execute<TData, TVariables>(options: MutationOptions<TData, Error, TVariables>, variables: TVariables) {
    return runtime.queryClient.getMutationCache().build(runtime.queryClient, options).execute(variables);
  }
  return {
    dependencies,
    configureFloor: () => track(createConfigureFloor(dependencies)),
    configureRoomType: () => track(createConfigureRoomType(dependencies)),
    configureRoomStatus: () => track(createConfigureRoomStatus(dependencies)),
    configureRoom: () => track(createConfigureRoom(dependencies)),
    configureBusinessPolicy: () => track(createConfigureBusinessPolicyFeature(dependencies)),
    configureSystemFlag: () => track(createConfigureSystemFlagFeature(dependencies)),
    createStaff: () => track(createCreateStaffFeature(dependencies)),
    availability: () =>
      track(
        createChangeAccommodationAvailability({
          ...dependencies,
          client: controlClient,
          onAvailabilityChanged: async (accommodation) => {
            suspended = accommodation.status === 'suspended';
            if (suspended) {
              for (const reset of proofResets) reset();
              await runtime.resources.cleanup();
              await runtime.queryClient.cancelQueries({
                predicate: (query) => query.queryKey.includes(sessionScope) && query.queryKey.includes(accommodationId),
              });
            }
          },
        }),
      ),
    permissions(staffId: string) {
      const args = { client, queryClient: runtime.queryClient, staffId, getContext, onOwnAccessChanged };
      const grant = createGrantPermissions(args);
      const revoke = createRevokePermissions(args);
      const roles = createApplyStaffRoles(args);
      const delegations = createSetStaffDelegations(args);
      const reset = () => {
        grant.reset();
        revoke.reset();
        roles.reset();
        delegations.reset();
      };
      proofResets.add(reset);
      return {
        grant,
        revoke,
        roles,
        delegations,
        reset,
        dispose: () => {
          reset();
          proofResets.delete(reset);
        },
      };
    },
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
    /** Duty timing is refetched independently; extending a shift does not rotate login. */
    extendWorkShift(input: ExtendWorkShiftInput) {
      return execute(
        extendWorkShiftMutationOptions({
          ...dependencies,
          onShiftExtended: () =>
            runtime.queryClient.invalidateQueries({ queryKey: staffKeys.myShift(sessionScope, accommodationId) }),
        }),
        input,
      );
    },
    setStaffActive(staffId: string, active: boolean) {
      const context = getContext();
      if (!context) return Promise.reject(new Error('Current identity is required'));
      const actorStaffId = context.actorType === 'STAFF' ? context.actorId : null;
      const perform = () =>
        execute(
          changeStaffStatusMutationOptions({
            ...dependencies,
            client: runtime.createScopedClient(
              sessionScope,
              (method) => !disposed && isActive(method),
              () => runtime.activeTransition === 'deactivate-self',
            ),
            actorStaffId,
            onSessionRevoked,
          }),
          { staffId, active },
        );
      return !active && staffId === actorStaffId
        ? runtime.transition('deactivate-self', () => runtime.beforeSessionEnds(perform))
        : perform();
    },
    dispose,
  };
}
