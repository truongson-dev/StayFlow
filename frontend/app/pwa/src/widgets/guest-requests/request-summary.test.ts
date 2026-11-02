import { expect, it } from 'vitest';
import type { GuestOrder } from '@repo/entities/guest-minimart';
import type { Locale, Message } from '@repo/shared/i18n';
import { translateGuest } from '../../shared/lib';
import { requestSummary } from './request-summary';

const order: GuestOrder = {
  id: 'o1',
  code: 'SO26-0026',
  type: 'MINIBAR',
  status: 'NEW',
  settlement: 'CASH',
  taskId: 't1',
  total: 32400,
  note: 'Ít đá',
  items: [
    { itemId: 'cola', itemName: 'Coca', qty: 2, unitPrice: 10800, lineTotal: 21600 },
    { itemId: 'beer', itemName: 'Bia', qty: 1, unitPrice: 10800, lineTotal: 10800 },
  ],
  servedAt: null,
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-10-05T01:00:00Z',
};
const message = (locale: Locale) => (value: Message) => translateGuest(locale, value.key, ...(value.values ?? []));
const space = (text: string) => text.replace(/\s/gu, ' ');

it("tells a minimart order in the guest's language from the order, not the staff's task text", () => {
  const task = { content: 'Đơn SO26-0026: Coca x2, Bia x1\nThu tiền mặt: 32.400 ₫' };
  expect(requestSummary(task, order, message('en'), 'en').map(space)).toEqual([
    'Order SO26-0026: Coca × 2, Bia × 1',
    '₫32,400 · Pay cash on delivery',
    'Note: Ít đá',
  ]);
  expect(requestSummary(task, { ...order, settlement: 'ROOM', note: null }, message('vi'), 'vi').map(space)).toEqual([
    'Đơn SO26-0026: Coca × 2, Bia × 1',
    '32.400 ₫ · Ghi vào phòng',
  ]);
  expect(requestSummary(task, order, message('ko'), 'ko')[0]).toBe('주문 SO26-0026: Coca × 2, Bia × 1');
});

it('keeps any other request as the guest wrote it', () => {
  expect(requestSummary({ content: 'Could we borrow an iron?' }, undefined, message('vi'), 'vi')).toEqual([
    'Could we borrow an iron?',
  ]);
});
