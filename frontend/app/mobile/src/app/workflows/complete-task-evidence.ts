import { taskAttachmentsQueryOptions } from '@repo/entities/task';
import { completeTaskMutationOptions } from '@repo/features/complete-task';
import {
  uploadEvidenceSelection,
  uploadTaskAttachmentMutationOptions,
  type UploadTaskAttachmentDependencies,
} from '@repo/features/upload-task-attachment';
import type { EvidenceCompletion } from '../../pages/tasks';

/** App coordinates peer features; each feature owns its mutation and invalidation. */
export function createEvidenceCompletion(dependencies: UploadTaskAttachmentDependencies): EvidenceCompletion {
  const { queryClient, client, sessionScope, accommodationId } = dependencies;
  return async (id, drafts, observer, finish = {}) => {
    const uploaded = await uploadEvidenceSelection(drafts, {
      ...observer,
      readExistingCount: async () => {
        const latest = await queryClient.fetchQuery({
          ...taskAttachmentsQueryOptions(client, sessionScope, accommodationId, id),
          staleTime: 0,
        });
        return latest.filter((item) => item.purpose === 'evidence').length;
      },
      upload: (file) =>
        queryClient
          .getMutationCache()
          .build(queryClient, uploadTaskAttachmentMutationOptions(dependencies))
          .execute({ id, purpose: 'evidence', file }),
    });
    if (!uploaded) return false;
    observer.onCompleting();
    if (!observer.isCurrent()) return false;
    await queryClient
      .getMutationCache()
      .build(queryClient, completeTaskMutationOptions(dependencies))
      .execute({ id, ...finish });
    return observer.isCurrent();
  };
}
