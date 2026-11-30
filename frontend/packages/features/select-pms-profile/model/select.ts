import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { createScopedOperation } from '@repo/shared/lib';
import { ApiRequestError, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { accommodationSchema, propertyKeys, type Accommodation, type PmsProfileId } from '@repo/entities/property';
import { accessKeys } from '@repo/entities/access';
import { pmsHoldsQueryOptions } from '@repo/entities/pms';

// NATIVE_PMS_PROFILE_ID switches the accommodation to native mode; EXTERNAL_PMS_PROFILE_ID to an external PMS.
export interface SelectPmsProfileDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  /** Return null when session or selected accommodation differs; dispose/reset on selection changes. */
  getScope: () => string | null;
}
/**
 * PUT /accommodations/{id}/pms-profile with the current authorized session. The backend only lets the Owner (or its Agency) switch,
 * because the mode moves money flows; the app hides the control for everyone else.
 */
export function createSelectPmsProfile({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
}: SelectPmsProfileDependencies) {
  const path = `/api/property/accommodations/${encodeURIComponent(accommodationId)}/pms-profile`;
  const workflow = createScopedOperation({
    getScope: () => (getScope() === sessionScope ? sessionScope : null),
    execute: async (profileId: PmsProfileId, signal) =>
      unwrapApiResult(await client.request(path, accommodationSchema, { method: 'PUT', json: { profileId }, signal })),
  });
  const holdsWorkflow = createScopedOperation({
    getScope: () => (getScope() === sessionScope ? sessionScope : null),
    execute: () => queryClient.fetchQuery(pmsHoldsQueryOptions(client, sessionScope, accommodationId)),
  });
  /**
   * What StayFlow still holds for this accommodation, read live: leaving native mode is refused while anything is
   * left, so the Owner is shown the items before anything is saved. A failed read is thrown, never read as "clear".
   */
  const readHolds = () => holdsWorkflow.execute(undefined);
  async function select(profileId: PmsProfileId) {
    let result: Accommodation;
    try {
      result = await workflow.execute(profileId);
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
    // The mode gates PMS pages and permissions, so every view of this accommodation re-reads it.
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: propertyKeys.accommodationLists(sessionScope) }),
      queryClient.invalidateQueries({
        queryKey: propertyKeys.accommodation(sessionScope, accommodationId),
        exact: true,
      }),
      queryClient.invalidateQueries({ queryKey: accessKeys.mine(sessionScope, accommodationId), exact: true }),
    ]);
    return result;
  }
  return {
    select,
    readHolds,
    reset: () => {
      workflow.reset();
      holdsWorkflow.reset();
    },
    mutations: {
      select: mutationOptions({ mutationFn: select, retry: false }),
      readHolds: mutationOptions({ mutationFn: readHolds, retry: false }),
    },
  };
}
