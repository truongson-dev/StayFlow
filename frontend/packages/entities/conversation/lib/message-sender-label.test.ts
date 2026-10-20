import { describe, expect, it } from 'vitest';
import { messageSchema } from '../model/conversation';
import { getMessageSenderLabel } from './message-sender-label';

const wireMessage = {
  id: 'message',
  channelId: 'channel',
  senderStaffId: 'other',
  senderReservationId: null,
  body: 'Hello',
  clientMessageId: 'client-message',
  createdAt: '2026-09-11T00:00:00Z',
  updatedAt: '2026-09-11T00:00:00Z',
  attachments: [],
};
const labels = { self: 'Bạn', guest: 'Khách lưu trú', staff: 'Nhân viên' };

describe('message sender labels', () => {
  it('preserves the response name through parsing and shows distinct staff names', () => {
    for (const name of ['Nguyễn An', 'Trần Bình']) {
      const message = messageSchema.parse({ ...wireMessage, senderName: `  ${name}  ` });
      expect(getMessageSenderLabel(message, 'self', labels)).toBe(name);
    }
  });
  it.each([undefined, null, '', '  '])('falls back for an unavailable name %s', (senderName) => {
    const message = messageSchema.parse({ ...wireMessage, senderName });
    expect(getMessageSenderLabel(message, 'self', labels)).toBe('Nhân viên');
  });
  it('recognizes owner messages without treating their author as staff or guest', () => {
    const message = messageSchema.parse({
      ...wireMessage,
      senderStaffId: null,
      senderOwnerId: 'owner',
      senderName: 'Owner name',
    });
    expect(getMessageSenderLabel(message, 'owner', labels)).toBe('Bạn');
    expect(getMessageSenderLabel(message, 'staff', labels)).toBe('Owner name');
  });
  it('preserves own-message and guest labels even when a response contains a name', () => {
    const own = messageSchema.parse({ ...wireMessage, senderStaffId: 'self', senderName: 'My name' });
    expect(getMessageSenderLabel(own, 'self', labels)).toBe('Bạn');
    const guest = messageSchema.parse({
      ...wireMessage,
      senderStaffId: null,
      senderReservationId: 'reservation',
      senderName: 'Guest name',
    });
    expect(getMessageSenderLabel(guest, 'self', labels)).toBe('Khách lưu trú');
    expect(getMessageSenderLabel(guest, 'self', { self: 'You', guest: 'Guest', staff: 'Staff' })).toBe('Guest');
  });
});
