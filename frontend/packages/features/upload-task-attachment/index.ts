import { taskAttachmentInputSchema } from '@repo/entities/task';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import type { FileInput, MultipartPort } from '@repo/shared/platform';
import { taskPath, taskAttachmentSchema, taskKeys, type Task } from '@repo/entities/task';

/** Presentation eligibility mirrors BE ownership; BE rechecks on every upload. */
export function canUploadTaskEvidence(
  task: Pick<Task, 'ownerStaffId' | 'status'> | null | undefined,
  actor: { id: string; isStaff: boolean; canComplete: boolean },
): boolean {
  return Boolean(
    task &&
    actor.isStaff &&
    actor.canComplete &&
    task.ownerStaffId === actor.id &&
    (task.status === 'claimed' || task.status === 'force_assigned'),
  );
}

export interface UploadTaskAttachmentInput {
  id: string;
  purpose: 'request' | 'evidence';
  file: FileInput;
  signal?: AbortSignal;
}
export interface UploadTaskAttachmentDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  multipart: MultipartPort;
}

export function uploadTaskAttachmentMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  multipart,
}: UploadTaskAttachmentDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async ({ id, purpose, file, signal }: UploadTaskAttachmentInput) => {
      // TaskMediaPolicy validates actual stored bytes; this is fast metadata feedback only.
      taskAttachmentInputSchema.parse({
        purpose,
        mediaType: file.mediaType.split(';')[0]?.trim().toLowerCase(),
        size: file.size,
      });
      const body = await multipart.build([{ kind: 'file', name: 'file', file }], signal);
      return unwrapApiResult(
        await client.request(`${taskPath(accommodationId, id)}/attachments`, taskAttachmentSchema, {
          method: 'POST',
          query: { purpose },
          body,
          signal,
        }),
      );
    },
    onSuccess: async (_attachment, { id }) => {
      await queryClient.invalidateQueries({ queryKey: taskKeys.attachments(sessionScope, accommodationId, id) });
    },
  });
}

export {
  MAX_TASK_EVIDENCE_FILES,
  EvidenceSelectionError,
  validateEvidenceSelection,
  uploadEvidenceSelection,
} from './evidence-selection';
