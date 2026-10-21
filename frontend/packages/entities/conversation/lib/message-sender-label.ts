import type { Message } from '../model/conversation';

export function getMessageSenderLabel(
  message: Pick<Message, 'senderStaffId' | 'senderOwnerId' | 'senderReservationId' | 'senderName'>,
  staffId: string,
  labels: { self: string; guest: string; staff: string },
): string {
  if (message.senderStaffId === staffId || message.senderOwnerId === staffId) return labels.self;
  if (message.senderReservationId) return labels.guest;
  return message.senderName?.trim() || labels.staff;
}
