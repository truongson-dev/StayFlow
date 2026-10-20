import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import type { FileInput, MultipartPort } from '@repo/shared/platform';
import {
  supportAttachmentPath,
  supportAttachmentSchema,
  supportKeys,
  type TicketCategory,
} from '@repo/entities/support';
import type { Message } from '@repo/shared/i18n';
import type { QueryClient } from '@tanstack/react-query';
import { supportContentSchema, executeSupportAction, openCategory } from './actions';

export interface SupportDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope(): string | null;
  /** Null for the Agency's own ticket to Admin. */
  accommodationId: string | null;
  multipart: MultipartPort;
  /** Fixed for this composer instance: a private note must never become an external reply on retry. */
  internal?: boolean;
}
/** `detail` is Vietnamese source copy the app translates; `message` keeps the same Vietnamese text. */
export class SupportSubmissionError extends Error {
  override readonly name = 'SupportSubmissionError';
  constructor(readonly detail: Message) {
    super(detail.key);
  }
}
export const supportFileAccept = 'image/png,image/jpeg,image/webp,application/pdf';
export function validateSupportFiles(files: readonly FileInput[]) {
  if (files.length > 5) throw new SupportSubmissionError({ key: 'Tối đa 5 tệp đính kèm.' });
  for (const file of files) {
    if (!supportFileAccept.split(',').includes(file.mediaType) || file.size <= 0 || file.size > 10 * 1024 * 1024)
      throw new SupportSubmissionError({ key: 'Chọn ảnh PNG, JPEG, WebP hoặc PDF, tối đa 10 MB mỗi tệp.' });
  }
}
export type SupportSubmission = { content: string; files: readonly FileInput[] } & (
  { category: TicketCategory; ticketId?: never } | { ticketId: string; category?: never }
);

/** A view-scoped checkpoint preserves the saved text when uploading its files fails. */
export function createSupportSubmission(d: SupportDependencies) {
  let checkpoint: { ticketId: string; messageId?: string; files: readonly FileInput[] } | undefined;
  let running = false;
  const guard = () => {
    if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
  };
  return {
    get saved() {
      return checkpoint !== undefined;
    },
    async submit(input: SupportSubmission): Promise<string> {
      guard();
      if (running) throw new SupportSubmissionError({ key: 'Đang gửi yêu cầu…' });
      validateSupportFiles(checkpoint?.files ?? input.files);
      running = true;
      try {
        if (!checkpoint) {
          const content = supportContentSchema.parse(input.content);
          if (input.ticketId) {
            const message = await executeSupportAction(d.client, {
              kind: 'reply',
              accommodationId: d.accommodationId,
              id: input.ticketId,
              internal: d.internal,
              content,
            });
            checkpoint = { ticketId: input.ticketId, messageId: message.id, files: [...input.files] };
          } else {
            const ticket = await executeSupportAction(d.client, {
              kind: 'open',
              accommodationId: d.accommodationId,
              content,
              category: openCategory(d.accommodationId, input.category),
            });
            checkpoint = { ticketId: ticket.id, files: [...input.files] };
          }
        }
        guard();
        const saved = checkpoint;
        if (saved.files.length) {
          const path = supportAttachmentPath(d.accommodationId, saved.ticketId);
          // Reconcile a lost upload response before retrying an already committed batch.
          const existing = unwrapApiResult(
            await d.client.request(path, supportAttachmentSchema.array(), { query: { messageId: saved.messageId } }),
          );
          guard();
          const unmatched = [...existing];
          const remaining = saved.files.filter((file) => {
            const index = unmatched.findIndex(
              (item) =>
                item.originalFilename === file.name &&
                item.contentType === file.mediaType &&
                item.sizeBytes === file.size,
            );
            if (index < 0) return true;
            unmatched.splice(index, 1);
            return false;
          });
          if (remaining.length) {
            const body = await d.multipart.build(
              remaining.map((file) => ({ kind: 'file' as const, name: 'files', file })),
            );
            guard();
            unwrapApiResult(
              await d.client.request(path, supportAttachmentSchema.array(), {
                method: 'POST',
                query: { messageId: saved.messageId },
                body,
              }),
            );
          }
        }
        guard();
        checkpoint = undefined;
        return saved.ticketId;
      } finally {
        running = false;
        if (d.getScope() === d.sessionScope)
          void d.queryClient.invalidateQueries({ queryKey: supportKeys.all(d.sessionScope) });
      }
    },
  };
}
