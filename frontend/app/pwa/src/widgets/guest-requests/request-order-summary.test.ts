import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '@di/ui';
import type { GuestOrder } from '@repo/entities/guest-minimart';
import { RequestOrderSummary } from './request-order-summary';

vi.stubGlobal('React', React);
vi.mock('@/shared/lib', () => ({
  formatPrice: (value: number) => `${value} VND`,
  useGuestText: () => ({ t: (value: string) => value, locale: 'vi', message: (value: { key: string }) => value.key }),
}));
const order: GuestOrder = {
  id: 'order',
  code: 'SO-1',
  type: 'MINIBAR',
  status: 'NEW',
  settlement: 'CASH',
  taskId: 'task',
  total: 12000,
  note: 'Giao sau 18 giờ',
  items: [{ itemId: 'water', itemName: 'Nước suối', qty: 2, unitPrice: 5000, lineTotal: 11000 }],
  servedAt: null,
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-10-14T00:00:00Z',
};
const render = (value: GuestOrder) =>
  renderToStaticMarkup(
    React.createElement(UIProvider, null, React.createElement(RequestOrderSummary, { order: value })),
  );
describe('structured service order content', () => {
  it('keeps server snapshot line and order totals, quantities and note without recalculating', () => {
    const markup = render(order).replace(/<style[\s\S]*?<\/style>/g, '');
    for (const text of ['Nước suối', '2 × 5000 VND', '11000 VND', '12000 VND', 'Giao sau 18 giờ']) {
      expect(markup).toContain(text);
    }
    expect(markup).not.toContain('10000 VND');
  });
  it('omits empty notes and displays the actual settlement method', () => {
    const markup = render({ ...order, note: null, settlement: 'ROOM' }).replace(/<style[\s\S]*?<\/style>/g, '');
    expect(markup).not.toContain('Ghi chú cho nhân viên');
    expect(markup).toContain('Ghi vào phòng');
  });
});
