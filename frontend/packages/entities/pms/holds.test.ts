import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { balanceHoldTarget, inHouseHoldTarget, pmsHoldCount, pmsHoldsQueryOptions, pmsHoldsSchema } from './holds';

const empty = { inHouse: [], awaitingBookings: [], deposits: [], balances: [], openCashShift: null, debts: [] };

afterEach(() => vi.useRealTimers());

describe('PMS holds', () => {
  it('parses the backend shape with its nullable links', () => {
    const parsed = pmsHoldsSchema.parse({
      inHouse: [
        { rooms: ['102'], bookingId: null, bookingCode: null, reservationId: 'r', stayCode: 'ST-1', due: null },
      ],
      awaitingBookings: [{ bookingId: 'b', bookingCode: 'BK-1' }],
      deposits: [{ bookingId: 'b', bookingCode: 'BK-1', paid: 500000 }],
      balances: [
        { folioId: 'f', bookingId: null, bookingCode: null, reservationId: null, stayCode: null, balance: -1000 },
      ],
      openCashShift: { shiftId: 's', businessDate: '2026-11-01', sequence: 2 },
      debts: [{ debtId: 'd', code: 'D-1', kind: 'AP', partyName: 'Supplier', remaining: 7 }],
    });
    expect(pmsHoldCount(parsed)).toBe(6);
    expect(pmsHoldsSchema.safeParse({ ...empty, debts: [{ debtId: 'd', kind: 'XX' }] }).success).toBe(false);
  });
  it('counts nothing left as zero', () => expect(pmsHoldCount(pmsHoldsSchema.parse(empty))).toBe(0));
  it('opens the booking of a stay, or the reservation of a walk-in', () => {
    const base = { rooms: ['1'], bookingCode: null, stayCode: null, due: null };
    expect(inHouseHoldTarget({ ...base, bookingId: 'b', reservationId: 'r' })).toEqual({ kind: 'booking', id: 'b' });
    expect(inHouseHoldTarget({ ...base, bookingId: null, reservationId: 'r' })).toEqual({
      kind: 'reservation',
      id: 'r',
    });
  });
  it('opens a balance by booking, else reservation, else nothing', () => {
    const base = { folioId: 'f', bookingCode: null, stayCode: null, balance: 1 };
    expect(balanceHoldTarget({ ...base, bookingId: 'b', reservationId: 'r' })).toEqual({ kind: 'booking', id: 'b' });
    expect(balanceHoldTarget({ ...base, bookingId: null, reservationId: 'r' })).toEqual({
      kind: 'reservation',
      id: 'r',
    });
    expect(balanceHoldTarget({ ...base, bookingId: null, reservationId: null })).toBeNull();
  });
  it('gives up a read that never answers instead of waiting forever', async () => {
    vi.useFakeTimers();
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    });
    const read = new QueryClient().fetchQuery(pmsHoldsQueryOptions(client, 's', 'a'));
    const settled = expect(read).rejects.toBeDefined();
    await vi.advanceTimersByTimeAsync(15001);
    await settled;
  });
});
