import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { createProofWorkflow, createScopedOperation } from '@repo/shared/lib';
import { ApiRequestError, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { accommodationSchema, propertyKeys, type Accommodation } from '@repo/entities/property';
import { accessKeys } from '@repo/entities/access';
import { availabilityCodeSchema } from './code';

const proofSchema = z.object({ challengeId: z.string().min(1) });
type AvailabilityAction = 'suspend' | 'resume';
export interface AccommodationAvailabilityDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  /** Return null when session or selected accommodation differs; dispose/reset on selection changes. */
  getScope: () => string | null;
  /** App stops/re-evaluates this accommodation's protected queries, without global owner logout. */
  onAvailabilityChanged: (accommodation: Accommodation) => void | Promise<void>;
}
export function createChangeAccommodationAvailability({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
  onAvailabilityChanged,
}: AccommodationAvailabilityDependencies) {
  const path = `/api/property/accommodations/${encodeURIComponent(accommodationId)}`;
  const workflow = createProofWorkflow({
    getScope: () => (getScope() === sessionScope ? sessionScope : null),
    request: async (action: AvailabilityAction, signal) =>
      unwrapApiResult(await client.request(`${path}/${action}/challenge`, proofSchema, { method: 'POST', signal })),
    submit: async (action, proof, code, signal) =>
      unwrapApiResult(
        await client.request(`${path}/${action}`, accommodationSchema, {
          method: 'POST',
          json: { ...proof, code },
          signal,
        }),
      ),
  });
  let pendingAction: AvailabilityAction | null = null;
  function reset() {
    pendingAction = null;
    workflow.reset();
  }
  async function request(action: AvailabilityAction) {
    pendingAction = action;
    return workflow.request(action);
  }
  async function submit(action: AvailabilityAction, code: string) {
    availabilityCodeSchema.parse(code);
    if (pendingAction !== action) throw new Error('Request a challenge for this action first');
    pendingAction = null;
    let result: Accommodation;
    try {
      result = await workflow.submit(code);
    } catch (error: unknown) {
      if (
        getScope() === sessionScope &&
        error instanceof ApiRequestError &&
        error.error.kind === 'http' &&
        error.error.status === 409
      ) {
        await queryClient.invalidateQueries({
          queryKey: propertyKeys.accommodation(sessionScope, accommodationId),
          exact: true,
        });
      }
      throw error;
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: propertyKeys.accommodationLists(sessionScope) }),
      queryClient.invalidateQueries({
        queryKey: propertyKeys.accommodation(sessionScope, accommodationId),
        exact: true,
      }),
      queryClient.invalidateQueries({ queryKey: accessKeys.mine(sessionScope, accommodationId), exact: true }),
    ]);
    if (getScope() === sessionScope) await onAvailabilityChanged(result);
    return result;
  }
  const requestSuspend = () => request('suspend');
  const suspend = (code: string) => submit('suspend', code);
  const resumeOperation = createScopedOperation({
    getScope: () => (getScope() === sessionScope ? sessionScope : null),
    execute: async (_: void, signal) =>
      unwrapApiResult(await client.request(`${path}/resume`, accommodationSchema, { method: 'POST', signal })),
  });
  const resume = async () => {
    const result = await resumeOperation.execute();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: propertyKeys.accommodationLists(sessionScope) }),
      queryClient.invalidateQueries({
        queryKey: propertyKeys.accommodation(sessionScope, accommodationId),
        exact: true,
      }),
      queryClient.invalidateQueries({ queryKey: accessKeys.mine(sessionScope, accommodationId), exact: true }),
    ]);
    if (getScope() === sessionScope) await onAvailabilityChanged(result);
    return result;
  };
  return {
    requestSuspend,
    suspend,
    resume,
    reset: () => {
      reset();
      resumeOperation.reset();
    },
    hasProof: workflow.hasProof,
    mutations: {
      requestSuspend: mutationOptions({ mutationFn: requestSuspend, retry: false, gcTime: 0 }),
      suspend: mutationOptions({ mutationFn: suspend, retry: false }),
      resume: mutationOptions({ mutationFn: resume, retry: false }),
    },
  };
}
