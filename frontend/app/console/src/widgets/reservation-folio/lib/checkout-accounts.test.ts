import { describe, expect, it } from 'vitest';
import type { BookingFolios, Folio, FolioAccount } from '@repo/entities/folio';
import { checkoutAccounts, nextCheckoutAccount } from './checkout-accounts';

const at = '2026-10-24T00:00:00Z';
const account = (id: string, balance: number, ...rooms: string[]): FolioAccount => ({
  folio: {
    id,
    bookingId: 'booking',
    status: 'OPEN',
    closedAt: null,
    subtotal: 100,
    vat: 0,
    total: 100,
    paid: 100 - balance,
    balance,
    charges: [],
    payments: [],
    transfers: [],
    createdAt: at,
    updatedAt: at,
  } satisfies Folio,
  rooms: rooms.map((reservationId) => ({ reservationId, kinds: ['STAY', 'SERVICE'] })),
});
const separate: BookingFolios = {
  mode: 'SEPARATE',
  folios: [account('a', 0, 'room-a'), account('b', 100, 'room-b'), account('c', -100, 'room-c')],
};

describe('checkout accounts', () => {
  it('keeps opposing balances apart on a whole booking although it nets to zero', () => {
    expect(checkoutAccounts(separate, 'room-a', true).map(({ folio }) => [folio.id, folio.balance])).toEqual([
      ['a', 0],
      ['b', 100],
      ['c', -100],
    ]);
  });

  it('shows one stay only the accounts covering it', () => {
    expect(checkoutAccounts(separate, 'room-b', false).map(({ folio }) => folio.id)).toEqual(['b']);
  });

  it('opens on the account the server settles next, even a settled one', () => {
    expect(nextCheckoutAccount(separate.folios, 'a')?.folio.id).toBe('a');
  });

  it('opens on money still to deal with when the server names none', () => {
    expect(nextCheckoutAccount(separate.folios)?.folio.id).toBe('b');
    expect(nextCheckoutAccount(separate.folios, null)?.folio.id).toBe('b');
    expect(nextCheckoutAccount(separate.folios, 'gone')?.folio.id).toBe('b');
  });

  it('falls back to the first account when everything is settled', () => {
    expect(nextCheckoutAccount([account('x', 0, 'r'), account('y', 0, 's')])?.folio.id).toBe('x');
    expect(nextCheckoutAccount([])).toBeUndefined();
  });
});
