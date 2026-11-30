import type { FileInput } from '@repo/shared/platform';

/** Mirrors communication's MessageMediaPolicy; used by every chat composer and send action. */
export const messageMediaPolicy = {
  maxAttachments: 10,
  maxBytes: 25 * 1024 * 1024,
} as const;

const accepted = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  // Missing/generic metadata is verified by content sniffing on the backend.
  'application/octet-stream',
  '',
]);

export type MessageFileProblem = 'limit' | 'size' | 'type';
export class MessageFileError extends Error {
  constructor(
    readonly problem: MessageFileProblem,
    message: string,
  ) {
    super(message);
    this.name = 'MessageFileError';
  }
}

export function validateMessageFiles(files: readonly FileInput[]) {
  if (files.length < 1 || files.length > messageMediaPolicy.maxAttachments)
    throw new MessageFileError('limit', `Supply 1 to ${messageMediaPolicy.maxAttachments} message attachments`);
  for (const file of files) {
    if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > messageMediaPolicy.maxBytes)
      throw new MessageFileError(
        'size',
        `Attachment must be nonempty and at most ${messageMediaPolicy.maxBytes / 1024 / 1024} MiB`,
      );
    if (!accepted.has(file.mediaType.split(';')[0]?.trim().toLowerCase() ?? ''))
      throw new MessageFileError('type', 'Unsupported message media type');
  }
}
