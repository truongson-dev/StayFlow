import type { Message } from '@repo/shared/i18n';
import type { SupportTicket, TicketCategory, TicketStatus } from '../model/support.schema';

/** One label set for support tickets in every app (C12); each app translates the `Message`. */
// Hotel tickets use the first five; the Agency-only two keep every server category renderable.
export const supportCategoryLabels: Readonly<Record<TicketCategory, Message>> = {
  BUG: { key: 'Báo lỗi' },
  TECHNICAL: { key: 'Vấn đề kỹ thuật' },
  USAGE: { key: 'Hướng dẫn sử dụng' },
  FEEDBACK: { key: 'Góp ý cải thiện' },
  OTHER: { key: 'Vấn đề khác' },
  SUGGESTION: { key: 'Đề xuất' },
  SUPPORT: { key: 'Hỗ trợ' },
};

export const supportStatusLabels: Readonly<Record<TicketStatus, Message>> = {
  OPEN: { key: 'Chờ tiếp nhận' },
  ACCEPTED: { key: 'Đang xử lý' },
  COMPLETED: { key: 'Đã hoàn thành' },
};

/** Who wrote a ticket or message, or who handles the ticket. */
export type SupportParty = SupportTicket['senderType'];
export const supportPartyLabels: Readonly<Record<SupportParty, Message>> = {
  OWNER: { key: 'Chủ cơ sở' },
  STAFF: { key: 'Nhân viên' },
  AGENCY: { key: 'Agency hỗ trợ' },
  ADMIN: { key: 'Admin' },
};
