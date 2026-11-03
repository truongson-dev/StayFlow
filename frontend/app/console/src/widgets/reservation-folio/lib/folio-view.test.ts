import { describe, expect, it, vi } from 'vitest';
import type { FolioAccount, FolioMoneyLine } from '@repo/entities/folio';
import { formatMoney } from '@repo/shared/lib';

vi.mock('@/shared/lib', () => ({ paymentMethodLabels: { CASH: 'Tiền mặt', DIRECT_BILL: 'Công nợ' } }));
import { accountTitle, folioLineView, stayDates, type FolioRoom } from './folio-view';

const t = (key: string, ...values: unknown[]) =>
  values.reduce<string>((text, value, index) => text.replace(`{${index}}`, String(value)), key);
const intl = 'vi-VN';
const timeZone = 'Asia/Ho_Chi_Minh';
const money = (amount: number) => formatMoney(amount, intl);
const rooms: Record<string, FolioRoom> = {
  a: { roomCode: '201', checkIn: '2026-11-02T07:00:00Z', checkOut: '2026-11-04T05:00:00Z' },
  b: { roomCode: '202', checkIn: '2026-11-01T07:00:00Z', checkOut: '2026-11-05T05:00:00Z' },
};
const roomOf = (id: string) => rooms[id];
const account = (id: string, ...roomIds: string[]) =>
  ({
    folio: { id },
    rooms: roomIds.map((reservationId) => ({ reservationId, kinds: ['STAY', 'SERVICE'] })),
  }) as FolioAccount;
const group = account('group', 'a', 'b');
const other = account('other', 'a');
const view = (line: FolioMoneyLine, shown = group) =>
  folioLineView(line, {
    account: shown,
    accountOf: (id) => [group, other].find(({ folio }) => folio.id === id),
    roomOf,
    timeZone,
    intl,
    t,
  });
const charge = (fields: object) =>
  ({
    kind: 'charge',
    id: 'c',
    at: '2026-11-03T00:00:00Z',
    amount: 500000,
    charge: { type: 'SERVICE', description: 'Nước suối', originReservationId: 'a', ...fields },
  }) as FolioMoneyLine;
const payment = (fields: object, amount = 300000) =>
  ({
    kind: 'payment',
    id: 'p',
    at: '2026-11-03T00:00:00Z',
    amount,
    payment: { kind: 'PAYMENT', method: 'CASH', reference: null, note: null, debtId: null, ...fields },
  }) as FolioMoneyLine;
const moved = (amount: number, otherFolioId = 'other') =>
  ({ kind: 'transfer', id: 't', at: '2026-11-03T00:00:00Z', amount, otherFolioId }) as FolioMoneyLine;

describe('folio view', () => {
  it('names an account for the reader', () => {
    expect(accountTitle(other, roomOf, t)).toBe('Chi phí phòng 201');
    expect(accountTitle(group, roomOf, t)).toBe('Chi phí cả đoàn');
  });

  it('spans earliest arrival to latest departure', () => {
    expect(stayDates([rooms.a!, rooms.b!], intl, timeZone)).toBe('01/11 – 05/11');
    expect(stayDates([], intl, timeZone)).toBe('');
  });

  it('shows a room line as its nights and days', () => {
    expect(view(charge({ type: 'ROOM' }))).toMatchObject({
      title: 'Tiền phòng · 2 đêm',
      date: '02/11 – 04/11',
      room: '201',
      amount: money(500000),
      tone: 'plain',
    });
  });

  it('falls back to the charge text while the room is still unknown', () => {
    expect(view(charge({ type: 'ROOM', description: 'Tiền phòng', originReservationId: 'gone' }))).toMatchObject({
      title: 'Tiền phòng',
      date: '03/11',
      room: '—',
    });
  });

  it('shows a charge that reduces with a minus sign', () => {
    expect(view({ ...charge({ type: 'ADJUSTMENT' }), amount: -5000 } as FolioMoneyLine).amount).toBe(`−${money(5000)}`);
  });

  it('puts money in with a plus and says who it was for', () => {
    expect(view(payment({ reference: 'CK-1' }))).toMatchObject({
      title: 'Thanh toán',
      detail: 'Tiền mặt · Tiền vào · CK-1',
      room: 'Cả đoàn',
      amount: `+${money(300000)}`,
      tone: 'in',
    });
    expect(view(payment({ reservationId: 'b' })).room).toBe('202');
    expect(view(payment({}), other).room).toBe('201');
  });

  it('calls a refund what it is, and a receivable what the desk did', () => {
    expect(view(payment({ kind: 'REFUND' }, -300000))).toMatchObject({
      title: 'Hoàn tiền',
      amount: `−${money(300000)}`,
      tone: 'out',
    });
    expect(view(payment({ kind: 'REFUND', debtId: 'd' }, -1)).title).toBe('Giảm công nợ');
    expect(view(payment({ method: 'DIRECT_BILL' })).title).toBe('Chuyển cho bên khác trả');
  });

  it('shows money moved in from the group deposit, and where it left to', () => {
    expect(view(moved(100000))).toMatchObject({
      title: 'Chuyển từ cọc đoàn',
      amount: `+${money(100000)}`,
      tone: 'in',
    });
    expect(view(moved(-100000))).toMatchObject({
      title: 'Chuyển sang Chi phí phòng 201',
      amount: `−${money(100000)}`,
      tone: 'out',
    });
    expect(view(moved(-1, 'closed')).title).toBe('Chuyển sang chi phí khác');
  });
});
