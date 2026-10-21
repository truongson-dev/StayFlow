import { z } from 'zod';
import type { HttpClient } from '@repo/shared/api';
import {
  taskListInputSchema,
  type TaskListInput,
  taskSchema,
  taskOfferSchema,
  taskPageSchema,
  taskActivityPageSchema,
  taskAttachmentSchema,
  taskStaffSchema,
  taskPaginationSchema,
  type TaskPagination,
} from '../model/task.schema';

export function taskCollectionPath(accommodationId: string) {
  return `/api/task/accommodations/${encodeURIComponent(accommodationId)}/tasks`;
}
export function taskPath(accommodationId: string, taskId: string) {
  return `${taskCollectionPath(accommodationId)}/${encodeURIComponent(taskId)}`;
}
export function taskAttachmentPath(accommodationId: string, taskId: string, attachmentId: string) {
  return `${taskPath(accommodationId, taskId)}/attachments/${encodeURIComponent(attachmentId)}/content`;
}
export function createTaskApi(client: HttpClient) {
  return {
    list: (accommodationId: string, pagination: TaskListInput = {}, signal?: AbortSignal) =>
      client.request(taskCollectionPath(accommodationId), taskPageSchema, {
        query: taskListQuery(pagination),
        signal,
      }),
    detail: (accommodationId: string, taskId: string, signal?: AbortSignal) =>
      client.request(taskPath(accommodationId, taskId), taskSchema, { signal }),
    offer: (accommodationId: string, taskId: string, signal?: AbortSignal) =>
      client.request(`${taskPath(accommodationId, taskId)}/offer`, taskOfferSchema, { signal }),
    eligibleStaff: (accommodationId: string, taskId: string, signal?: AbortSignal) =>
      client.request(`${taskPath(accommodationId, taskId)}/eligible-staff`, z.array(taskStaffSchema), { signal }),
    activities: (accommodationId: string, taskId: string, pagination: TaskPagination = {}, signal?: AbortSignal) =>
      client.request(`${taskPath(accommodationId, taskId)}/activities`, taskActivityPageSchema, {
        query: taskPaginationSchema.parse(pagination),
        signal,
      }),
    attachments: (accommodationId: string, taskId: string, signal?: AbortSignal) =>
      client.request(`${taskPath(accommodationId, taskId)}/attachments`, z.array(taskAttachmentSchema), { signal }),
    attachment: (accommodationId: string, taskId: string, attachmentId: string, signal?: AbortSignal) =>
      client.request(
        `${taskPath(accommodationId, taskId)}/attachments/${encodeURIComponent(attachmentId)}`,
        taskAttachmentSchema,
        { signal },
      ),
    // Binary contents are fetched on demand, never cached in the query store.
    downloadAttachment: (accommodationId: string, taskId: string, attachmentId: string, signal?: AbortSignal) =>
      client.requestBlob(taskAttachmentPath(accommodationId, taskId, attachmentId), { signal }),
  };
}

function taskListQuery(input: TaskListInput) {
  const { statuses, ...query } = taskListInputSchema.parse(input);
  return { ...query, ...(statuses ? { statuses: [...new Set(statuses)].sort().join(',') } : {}) };
}
