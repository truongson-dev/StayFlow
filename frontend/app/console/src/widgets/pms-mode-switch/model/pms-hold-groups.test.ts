import { describe, expect, it } from 'vitest';
import type { PmsHolds } from '@repo/entities/pms';
import { translate, type Locale } from '@repo/shared/i18n';
import { consoleI18n, consoleNamespace } from '../../../shared/i18n';
import { pmsHoldGroups } from './pms-hold-groups';

const t =
  (locale: Locale) =>
  (key: string, ...values: unknown[]) =>
    translate(consoleI18n, consoleNamespace, key, values, locale);
const none: PmsHolds = {
  inHouse: [],
  awaitingBookings: [],
  deposits: [],
  balances: [],
  openCashShift: null,
  debts: [],
};
const groups = (holds: PmsHolds, locale: Locale = 'vi') =>
  pmsHoldGroups(holds, { t: t(locale), intl: locale === 'vi' ? 'vi-VN' : 'en-US' });

describe('PMS hold groups', () => {
  it('shows nothing for a hotel with nothing left', () => expect(groups(none)).toEqual([]));
  it('lists one row per item, grouped by kind, each pointing at its own record', () => {
    const result = groups({
      inHouse: [
        { rooms: ['102'], bookingId: 'b1', bookingCode: 'BK-1024', reservationId: 'r1', stayCode: 'ST-1', due: 0 },
        { rooms: ['201', '202'], bookingId: null, bookingCode: null, reservationId: 'r2', stayCode: 'ST-9', due: null },
      ],
      awaitingBookings: [{ bookingId: 'b2', bookingCode: 'BK-1040' }],
      deposits: [{ bookingId: 'b3', bookingCode: 'BK-1038', paid: 500000 }],
      balances: [
        {
          folioId: 'f1',
          bookingId: 'b4',
          bookingCode: 'BK-0996',
          reservationId: null,
          stayCode: null,
          balance: 120000,
        },
        { folioId: 'f2', bookingId: 'b5', bookingCode: 'BK-0997', reservationId: null, stayCode: null, balance: -5000 },
        { folioId: 'f3', bookingId: null, bookingCode: null, reservationId: null, stayCode: null, balance: 1 },
      ],
      openCashShift: { shiftId: 's1', businessDate: '2026-11-01', sequence: 2 },
      debts: [
        { debtId: 'd1', code: 'D-1', kind: 'AR', partyName: 'Công ty A', remaining: 100000 },
        { debtId: 'd2', code: 'D-2', kind: 'AP', partyName: 'Nhà cung cấp B', remaining: 200000 },
      ],
    });
    expect(result.map((group) => [group.key, group.title, group.rows.length])).toEqual([
      ['in-house', 'Khách đang ở', 2],
      ['awaiting', 'Đặt phòng chưa đến', 1],
      ['deposit', 'Tiền cọc đã thu', 1],
      ['balance', 'Tiền còn dư hoặc còn thiếu', 3],
      ['debt', 'Công nợ chưa tất toán', 2],
      ['cash-shift', 'Ca thu ngân đang mở', 1],
    ]);
    const rows = Object.fromEntries(result.map((group) => [group.key, group.rows]));
    expect(rows['in-house']!.map((row) => [row.text, row.target])).toEqual([
      ['Phòng 102 · BK-1024', { kind: 'booking', id: 'b1' }],
      ['Phòng 201, 202 · Khách vãng lai · ST-9', { kind: 'reservation', id: 'r2' }],
    ]);
    expect(rows.awaiting![0]).toMatchObject({
      text: 'BK-1040 · cần hủy hoặc nhận phòng',
      target: { kind: 'booking', id: 'b2' },
    });
    expect(rows.deposit![0]!.target).toEqual({ kind: 'booking', id: 'b3' });
    expect(rows.deposit![0]!.text).toMatch(/^BK-1038 · đã cọc 500\.000/);
    expect(
      rows.balance!.map((row) =>
        row.text
          .split(' · ')
          .slice(0, 2)
          .map((part) => part.replace(/\d.*/, '')),
      ),
    ).toEqual([
      ['BK-', 'còn thiếu '],
      ['BK-', 'còn dư '],
      ['Chi phí không gắn đặt phòng', 'còn thiếu '],
    ]);
    expect(rows.balance!.map((row) => row.target)).toEqual([
      { kind: 'booking', id: 'b4' },
      { kind: 'booking', id: 'b5' },
      null,
    ]);
    expect(
      rows.debt!.map((row) =>
        row.text
          .split(' · ')
          .slice(0, 2)
          .map((part) => part.replace(/\d.*/, '')),
      ),
    ).toEqual([
      ['Công ty A', 'phải thu '],
      ['Nhà cung cấp B', 'phải trả '],
    ]);
    expect(rows.debt!.map((row) => row.target)).toEqual([
      { kind: 'debt', id: 'd1' },
      { kind: 'debt', id: 'd2' },
    ]);
    expect(rows['cash-shift']![0]).toMatchObject({ target: { kind: 'cash-shift', id: 's1' } });
    expect(rows['cash-shift']![0]!.text).toMatch(/^Ca 2, ngày /);
  });
  it('follows the active language', () => {
    const result = groups({ ...none, awaitingBookings: [{ bookingId: 'b', bookingCode: 'BK-1' }] }, 'en');
    expect(result[0]).toMatchObject({ title: 'Bookings awaiting arrival' });
    expect(result[0]!.rows[0]!.text).toBe('BK-1 · cancel or check in');
  });
});
