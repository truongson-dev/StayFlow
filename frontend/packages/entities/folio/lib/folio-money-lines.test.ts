import { describe, expect, it } from 'vitest';
import type { Folio, FolioCharge, Payment } from '../model/folio.schema';
import { chargeGross, folioMoneyLines } from './folio-money-lines';

const charge = (id: string, amount: number, vatAmount: number, createdAt: string, type = 'SERVICE') =>
  ({ id, type, amount, vatAmount, originReservationId: 'room', createdAt }) as FolioCharge;
const payment = (id: string, kind: 'PAYMENT' | 'REFUND', amount: number, paidAt: string) =>
  ({ id, kind, amount, paidAt }) as Payment;
const transfer = (id: string, paymentId: string, fromFolioId: string, toFolioId: string, amount: number) =>
  ({
    id,
    paymentId,
    method: 'CASH',
    fromFolioId,
    toFolioId,
    amount,
    createdAt: '2026-11-02T00:00:00Z',
  }) as Folio['transfers'][number];
const folio = (fields: Partial<Pick<Folio, 'charges' | 'payments' | 'transfers'>>) => ({
  id: 'mine',
  charges: [],
  payments: [],
  transfers: [],
  ...fields,
});

describe('folio money lines', () => {
  it('counts VAT in a charge', () => {
    expect(chargeGross({ amount: 100, vatAmount: 8 })).toBe(108);
  });

  it('puts charges, receipts and moved money in one list, oldest first', () => {
    const lines = folioMoneyLines(
      folio({
        charges: [charge('later', 100, 0, '2026-11-03T00:00:00Z')],
        payments: [payment('first', 'PAYMENT', 50, '2026-11-01T00:00:00Z')],
        transfers: [transfer('t', 'p', 'other', 'mine', 20)],
      }),
    );
    expect(lines.map((line) => line.kind)).toEqual(['payment', 'transfer', 'charge']);
  });

  it('adds up to the figures of the folio', () => {
    const lines = folioMoneyLines(
      folio({
        charges: [charge('c', 100, 8, '2026-11-01T00:00:00Z'), charge('d', -10, 0, '2026-11-01T00:00:00Z')],
        payments: [
          payment('p', 'PAYMENT', 200, '2026-11-01T00:00:00Z'),
          payment('r', 'REFUND', 50, '2026-11-02T00:00:00Z'),
        ],
        transfers: [transfer('in', 'x', 'other', 'mine', 30), transfer('out', 'y', 'mine', 'other', 12)],
      }),
    );
    const sum = (...kinds: string[]) =>
      lines.filter((line) => kinds.includes(line.kind)).reduce((total, line) => total + line.amount, 0);
    expect(sum('charge')).toBe(98);
    expect(sum('payment', 'transfer')).toBe(168);
  });

  it('nets a move and its undo out of the list', () => {
    const lines = folioMoneyLines(
      folio({ transfers: [transfer('a', 'p', 'other', 'mine', 30), transfer('b', 'p', 'mine', 'other', 30)] }),
    );
    expect(lines).toEqual([]);
  });

  it('keeps what is left of a partly undone move', () => {
    const lines = folioMoneyLines(
      folio({ transfers: [transfer('a', 'p', 'other', 'mine', 30), transfer('b', 'p', 'mine', 'other', 10)] }),
    );
    expect(lines).toMatchObject([{ kind: 'transfer', amount: 20, otherFolioId: 'other' }]);
  });

  it('reads a room line at the start of its stay, other lines when they were posted', () => {
    const lines = folioMoneyLines(
      folio({
        charges: [
          charge('room', 100, 0, '2026-11-05T00:00:00Z', 'ROOM'),
          charge('fee', 100, 0, '2026-11-04T00:00:00Z'),
        ],
      }),
      () => '2026-11-01T00:00:00Z',
    );
    expect(lines.map((line) => [line.id, line.at])).toEqual([
      ['room', '2026-11-01T00:00:00Z'],
      ['fee', '2026-11-04T00:00:00Z'],
    ]);
  });
});
