import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { runAbortable } from '@repo/shared/lib';
import { createStaffApi } from './staff-api';
import type { StaffListInput, StaffActivitiesInput, OnDutyStaffInput } from '../model/staff.schema';

export const staffKeys = {
  all: ['staff'] as const,
  scope: (scope: string, id: string) => ['staff', scope, id] as const,
  myShift: (scope: string, id: string) => ['staff', scope, id, 'my-work-shift'] as const,
  profile: (scope: string, id: string, staffId: string) => ['staff', scope, id, 'profile', staffId] as const,
  lists: (scope: string, id: string) => ['staff', scope, id, 'list'] as const,
  list: (scope: string, id: string, input: StaffListInput = {}) =>
    ['staff', scope, id, 'list', { ...input, page: input.page ?? 0, size: input.size ?? 20 }] as const,
  onDuty: (scope: string, id: string, input: OnDutyStaffInput = {}) =>
    ['staff', scope, id, 'list', 'on-duty', { ...input, page: input.page ?? 0, size: input.size ?? 20 }] as const,
  activities: (scope: string, id: string) => ['staff', scope, id, 'activities'] as const,
  activitiesPage: (scope: string, id: string, input: StaffActivitiesInput = {}) =>
    ['staff', scope, id, 'activities', { ...input, size: input.size ?? 20 }] as const,
};

export function myWorkShiftQueryOptions(
  client: HttpClient,
  scope: string,
  id: string,
  now: () => number,
  readTimeoutMs?: number,
) {
  return queryOptions({
    queryKey: staffKeys.myShift(scope, id),
    queryFn: async ({ signal }) => {
      const readStartedAt = now();
      const read = (requestSignal: AbortSignal) => createStaffApi(client).myWorkShift(id, requestSignal);
      const result =
        readTimeoutMs === undefined
          ? await read(signal)
          : await runAbortable(read, { signal, timeoutMs: readTimeoutMs });
      return { ...unwrapApiResult(result), readStartedAt };
    },
    staleTime: 0,
  });
}
/** Resolve one staff profile through the existing paginated directory contract. */
export function staffProfileQueryOptions(client: HttpClient, scope: string, id: string, staffId: string) {
  return queryOptions({
    queryKey: staffKeys.profile(scope, id, staffId),
    queryFn: async ({ signal }) => {
      for (let page = 0; ; page += 1) {
        const result = unwrapApiResult(await createStaffApi(client).listStaff(id, { page, size: 100 }, signal));
        const match = result.items.find((item) => item.id === staffId);
        if (match || !result.hasNext) return match ?? null;
      }
    },
  });
}
export function staffListQueryOptions(client: HttpClient, scope: string, id: string, input: StaffListInput = {}) {
  return queryOptions({
    queryKey: staffKeys.list(scope, id, input),
    queryFn: async ({ signal }) => unwrapApiResult(await createStaffApi(client).listStaff(id, input, signal)),
  });
}
export function staffActivitiesQueryOptions(
  client: HttpClient,
  scope: string,
  id: string,
  input: StaffActivitiesInput = {},
) {
  return queryOptions({
    queryKey: staffKeys.activitiesPage(scope, id, input),
    queryFn: async ({ signal }) => unwrapApiResult(await createStaffApi(client).listActivities(id, input, signal)),
  });
}

export function onDutyStaffQueryOptions(client: HttpClient, scope: string, id: string, input: OnDutyStaffInput = {}) {
  return queryOptions({
    queryKey: staffKeys.onDuty(scope, id, input),
    queryFn: async ({ signal }) => unwrapApiResult(await createStaffApi(client).listOnDutyStaff(id, input, signal)),
  });
}
