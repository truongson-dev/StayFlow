import { expect, it, vi } from 'vitest';
import type { FolioAccount } from '@repo/entities/folio';
import { formatMoney } from '@repo/shared/lib';

vi.mock('@/shared/lib', () => ({
  formatDate: (instant: string) => instant.slice(0, 10),
  formatDateTime: (instant: string) => instant,
  paymentMethodLabels: { CASH: 'Tiền mặt' },
}));
import { checkoutBillDocument } from './checkout-bill';

const at = '2026-11-01T00:00:00Z';
const t = (key: string, ...values: unknown[]) =>
  values.reduce<string>((text, value, index) => text.replace(`{${index}}`, String(value)), key);
const account = {
  folio: {
    id: 'service',
    bookingId: 'booking',
    status: 'OPEN',
    closedAt: null,
    subtotal: 20000,
    vat: 0,
    total: 20000,
    paid: 20000,
    balance: 0,
    charges: [],
    payments: [],
    transfers: [
      {
        id: 't',
        paymentId: 'p',
        method: 'CASH',
        fromFolioId: 'group',
        toFolioId: 'service',
        amount: 20000,
        createdAt: at,
      },
    ],
    createdAt: at,
    updatedAt: at,
  },
  rooms: [{ reservationId: 'a', kinds: ['SERVICE'] }],
} satisfies FolioAccount;

it('prints one account as it stands, moved money included', () => {
  const document = checkoutBillDocument({
    account,
    accounts: [account],
    accountLabel: 'Dịch vụ phòng 201',
    roomOf: () => undefined,
    details: [{ label: 'Khách', value: 'Nguyễn An' }],
    updatedAt: Date.parse(at),
    timeZone: 'Asia/Ho_Chi_Minh',
    intl: 'vi-VN',
    t,
  });
  expect(JSON.stringify(document)).toContain('Chuyển từ cọc đoàn');
  expect(document.metadata).toEqual(expect.arrayContaining([{ label: 'Khách', value: 'Nguyễn An' }]));
  expect(document.totals).toEqual(
    expect.arrayContaining([expect.objectContaining({ label: 'Tổng cộng', value: formatMoney(20000, 'vi-VN') })]),
  );
});

it.each([
  { balance: 877500, pending: 27000, due: 850500, status: 'Khách còn phải trả' },
  { balance: 27000, pending: 27000, due: 0, status: 'Khách đã trả đủ, chờ bàn giao' },
  { balance: 0, pending: 0, due: 0, status: 'Đã quyết toán' },
  { balance: -540000, pending: 0, due: 540000, status: 'Cần hoàn lại' },
  { balance: -540000, pending: 27000, due: 540000, status: 'Cần hoàn lại' },
])('prints the guest amount and handover state for $status', ({ balance, pending, due, status }) => {
  const shown = { ...account, folio: { ...account.folio, balance, pendingCashAmount: pending } };
  const document = checkoutBillDocument({
    account: shown,
    accounts: [shown],
    accountLabel: 'Phòng 202',
    roomOf: () => undefined,
    details: [],
    updatedAt: Date.parse(at),
    timeZone: 'Asia/Ho_Chi_Minh',
    intl: 'vi-VN',
    t,
  });
  expect(document.status).toBe(status);
  expect(document.balance).toMatchObject({
    label: balance < 0 ? 'Cần hoàn lại' : 'Khách còn phải trả',
    value: formatMoney(due, 'vi-VN'),
  });
  expect(document.totals.some((row) => row.label === 'Khách đã trả cho buồng phòng (chờ bàn giao)')).toBe(pending > 0);
  expect(document.sections.find((section) => section.title === 'Lịch sử thanh toán')?.rows).toHaveLength(1);
});
