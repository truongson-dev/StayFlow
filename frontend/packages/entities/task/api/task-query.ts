import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  taskListInputSchema,
  type TaskListInput,
  taskPaginationSchema,
  type TaskPagination,
} from '../model/task.schema';
import { createTaskApi } from './task-api';

export const taskKeys = {
  scope: (sessionScope: string, accommodationId: string) => ['task', sessionScope, accommodationId] as const,
  lists: (sessionScope: string, accommodationId: string) =>
    [...taskKeys.scope(sessionScope, accommodationId), 'lists'] as const,
  detail: (sessionScope: string, accommodationId: string, id: string) =>
    [...taskKeys.scope(sessionScope, accommodationId), 'detail', id] as const,
  activities: (sessionScope: string, accommodationId: string, id: string) =>
    [...taskKeys.detail(sessionScope, accommodationId, id), 'activities'] as const,
  activityFeed: (scope: string, accommodationId: string, id: string) =>
    [...taskKeys.activities(scope, accommodationId, id), 'feed'] as const,
  activityPage: (sessionScope: string, accommodationId: string, id: string, pagination: TaskPagination = {}) =>
    [...taskKeys.activities(sessionScope, accommodationId, id), taskPaginationSchema.parse(pagination)] as const,
  offer: (sessionScope: string, accommodationId: string, id: string) =>
    [...taskKeys.detail(sessionScope, accommodationId, id), 'offer'] as const,
  attachments: (sessionScope: string, accommodationId: string, id: string) =>
    [...taskKeys.detail(sessionScope, accommodationId, id), 'attachments'] as const,
  eligibleStaff: (sessionScope: string, accommodationId: string, id: string) =>
    [...taskKeys.detail(sessionScope, accommodationId, id), 'eligible-staff'] as const,
};

export function taskActivityFeedQueryOptions(client: HttpClient, scope: string, accommodationId: string, id: string) {
  return infiniteQueryOptions({
    queryKey: taskKeys.activityFeed(scope, accommodationId, id),
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) =>
      unwrapApiResult(
        await createTaskApi(client).activities(accommodationId, id, { page: pageParam, size: 20 }, signal),
      ),
    getNextPageParam: (page) => (page.hasNext ? page.page + 1 : undefined),
  });
}

export function taskDetailQueryOptions(client: HttpClient, scope: string, accommodationId: string, id: string) {
  return queryOptions({
    queryKey: taskKeys.detail(scope, accommodationId, id),
    queryFn: async ({ signal }) => unwrapApiResult(await createTaskApi(client).detail(accommodationId, id, signal)),
  });
}
/** How the offer of a task ended, for pool staff who can no longer read the task itself. */
export function taskOfferQueryOptions(client: HttpClient, scope: string, accommodationId: string, id: string) {
  return queryOptions({
    queryKey: taskKeys.offer(scope, accommodationId, id),
    queryFn: async ({ signal }) => unwrapApiResult(await createTaskApi(client).offer(accommodationId, id, signal)),
  });
}
export function taskActivitiesQueryOptions(
  client: HttpClient,
  scope: string,
  accommodationId: string,
  id: string,
  pagination: TaskPagination = {},
) {
  return queryOptions({
    queryKey: taskKeys.activityPage(scope, accommodationId, id, pagination),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createTaskApi(client).activities(accommodationId, id, pagination, signal)),
  });
}
export function taskAttachmentsQueryOptions(client: HttpClient, scope: string, accommodationId: string, id: string) {
  return queryOptions({
    queryKey: taskKeys.attachments(scope, accommodationId, id),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createTaskApi(client).attachments(accommodationId, id, signal)),
  });
}
export function taskEligibleStaffQueryOptions(client: HttpClient, scope: string, accommodationId: string, id: string) {
  return queryOptions({
    queryKey: taskKeys.eligibleStaff(scope, accommodationId, id),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createTaskApi(client).eligibleStaff(accommodationId, id, signal)),
    staleTime: 0,
  });
}

/** Historical attachment metadata remains readable after removal from the active list. */
export function taskAttachmentQueryOptions(
  client: HttpClient,
  scope: string,
  accommodationId: string,
  taskId: string,
  attachmentId: string,
) {
  return queryOptions({
    queryKey: [...taskKeys.attachments(scope, accommodationId, taskId), attachmentId],
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createTaskApi(client).attachment(accommodationId, taskId, attachmentId, signal)),
  });
}

/** One server-filtered page within the actor's existing task visibility. */
export function taskPageQueryOptions(
  client: HttpClient,
  scope: string,
  accommodationId: string,
  filters: TaskListInput = {},
) {
  const input = taskListInputSchema.parse(filters);
  return queryOptions({
    queryKey: [...taskKeys.lists(scope, accommodationId), 'page', input] as const,
    queryFn: async ({ signal }) => unwrapApiResult(await createTaskApi(client).list(accommodationId, input, signal)),
  });
}
