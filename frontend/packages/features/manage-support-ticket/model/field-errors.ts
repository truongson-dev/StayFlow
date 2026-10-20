import { zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { supportContentSchema } from './actions';

/** A new ticket has one refusable value: what the sender needs help with. */
export const supportTicketFieldOrder = ['content'] as const;
export type SupportTicketField = (typeof supportTicketFieldOrder)[number];

/** Why `supportContentSchema` refuses the content of a new ticket. */
export function supportTicketFieldErrors(content: string): FieldErrors<SupportTicketField> {
  return zodFieldErrors(
    supportContentSchema.safeParse(content).error,
    supportTicketFieldOrder,
    { content: { key: 'Nhập nội dung cần hỗ trợ.' } },
    // The schema is the content itself, so its refusals carry no path.
    () => 'content',
  );
}
