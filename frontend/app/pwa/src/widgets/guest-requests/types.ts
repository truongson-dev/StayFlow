import type { CreateTaskDependencies, CreateTaskInput } from '@repo/features/create-task';
import type { FileInput, MultipartPort } from '@repo/shared/platform';
import type { Message } from '@repo/shared/i18n';
import type { GuestRequestProcess } from '@repo/features/guest-request-process';

export type GuestRequestDependencies = CreateTaskDependencies & { multipart: MultipartPort };
export type DownloadMessageAttachment = (
  channelId: string,
  messageId: string,
  attachmentId: string,
  filename: string,
) => Promise<void>;
export type LoadMessageAttachment = (
  channelId: string,
  messageId: string,
  attachmentId: string,
) => Promise<{ url: string; dispose: () => void }>;

export type SubscribeTaskChannel = (channelId: string) => () => void;

/** What the form tells the request's process case: it is shown, the guest began, the guest went back. */
export type RequestFormProcess = Pick<GuestRequestProcess, 'shown' | 'begun' | 'back'>;

export interface RequestSubmission {
  pending: boolean;
  error: 'case-used' | 'case-invalid' | 'failed' | 'upload-closed' | null;
  /** Copy for a specific backend rejection; when null the form explains `error` itself. */
  detail: Message | null;
  createdId: string | null;
  submit: (input: CreateTaskInput, files: readonly FileInput[]) => Promise<string>;
  reset: () => void;
}

/** In-memory draft owned by the guest page so Back never discards unsent text, files or a retry key. */
export interface RequestChatDraft {
  body: string;
  files: readonly FileInput[];
  clientMessageId: string | null;
}
