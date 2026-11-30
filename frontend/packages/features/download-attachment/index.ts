import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createConversationApi } from '@repo/entities/conversation';
import { createTaskApi } from '@repo/entities/task';

export interface DownloadAttachmentDependencies {
  client: HttpClient;
  accommodationId: string;
}

/** Where a binary attachment lives: a chat message or a task. */
export type AttachmentLocation =
  | { kind: 'message'; channelId: string; messageId: string; attachmentId: string }
  | { kind: 'task'; taskId: string; attachmentId: string };

/**
 * Fetches the bytes of one attachment on demand; they are never cached in the query store. A failed request throws
 * its `ApiRequestError`, and a signal that aborts cancels the request.
 */
export async function downloadAttachment(
  { client, accommodationId }: DownloadAttachmentDependencies,
  location: AttachmentLocation,
  signal?: AbortSignal,
): Promise<Blob> {
  if (location.kind === 'message')
    return createConversationApi(client).downloadAttachment(
      accommodationId,
      location.channelId,
      location.messageId,
      location.attachmentId,
      signal,
    );
  return unwrapApiResult(
    await createTaskApi(client).downloadAttachment(accommodationId, location.taskId, location.attachmentId, signal),
  );
}
