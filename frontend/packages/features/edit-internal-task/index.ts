import { mutationOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { taskPath, taskSchema, invalidateTaskQueries, type Task } from '@repo/entities/task';
import { hasPermission, type MyAccess } from '@repo/entities/access';
import { unwrapApiResult } from '@repo/shared/api';
import type { FileInput, MultipartPart } from '@repo/shared/platform';
import { taskAttachmentInputSchema } from '@repo/entities/task';
import type { HttpClient } from '@repo/shared/api';
import type { QueryClient } from '@tanstack/react-query';
import type { MultipartPort } from '@repo/shared/platform';
import { editInternalTaskSchema } from './model/input';
export interface EditInternalTaskDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  multipart: MultipartPort;
}

export { editInternalTaskSchema } from './model/input';
export function canEditInternalTask(task: Task, access: MyAccess): boolean {
  return Boolean(
    access.type === 'STAFF' &&
    task.createdByStaffId &&
    task.reservationId === null &&
    task.origin === 'manual' &&
    !['completed', 'cancelled_by_guest'].includes(task.status) &&
    access.roleCodes.includes('receptionist') &&
    hasPermission(access, 'task.task.create'),
  );
}
export function editInternalTaskMutationOptions(d: EditInternalTaskDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async ({
      id,
      changes,
      files,
    }: {
      id: string;
      changes: z.input<typeof editInternalTaskSchema>;
      files: FileInput[];
    }) => {
      const input = editInternalTaskSchema.parse(changes);
      for (const file of files)
        taskAttachmentInputSchema.parse({ purpose: 'request', mediaType: file.mediaType, size: file.size });
      const parts: MultipartPart[] = [
        { kind: 'text', name: 'content', value: input.content },
        { kind: 'text', name: 'expectedUpdatedAt', value: input.expectedUpdatedAt },
        ...input.retainedAttachmentIds.map((value) => ({
          kind: 'text' as const,
          name: 'retainedAttachmentIds',
          value,
        })),
        ...files.map((file) => ({ kind: 'file' as const, name: 'files', file })),
      ];
      return unwrapApiResult(
        await d.client.request(taskPath(d.accommodationId, id), taskSchema, {
          method: 'PUT',
          body: await d.multipart.build(parts),
        }),
      );
    },
    onSuccess: async (task) => {
      await invalidateTaskQueries(d.queryClient, d.sessionScope, d.accommodationId, task.id);
    },
  });
}
export {
  editInternalTaskFieldErrors,
  editInternalTaskFieldOrder,
  type EditInternalTaskField,
} from './model/field-errors';
