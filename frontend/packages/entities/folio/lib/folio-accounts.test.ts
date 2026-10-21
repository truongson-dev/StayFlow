import { describe, expect, it } from 'vitest';
import type { BookingFolios, FolioAccount } from '../model/booking-folios.schema';
import { coversRoom, folioAccountOf, folioAccountTitle, folioRoomIds, roomFolioAccounts } from './folio-accounts';

const account = (id: string, rooms: Record<string, readonly ('STAY' | 'SERVICE')[]>): FolioAccount =>
  ({
    folio: { id },
    rooms: Object.entries(rooms).map(([reservationId, kinds]) => ({ reservationId, kinds })),
  }) as FolioAccount;
const both = ['STAY', 'SERVICE'] as const;
const sharedAll: BookingFolios = { mode: 'SHARED_ALL', folios: [account('all', { a: both, b: both })] };
const separate: BookingFolios = {
  mode: 'SEPARATE',
  folios: [account('fa', { a: both }), account('fb', { b: both })],
};
const sharedStay: BookingFolios = {
  mode: 'SHARED_STAY',
  folios: [
    account('stay', { a: ['STAY'], b: ['STAY'] }),
    account('sa', { a: ['SERVICE'] }),
    account('sb', { b: ['SERVICE'] }),
  ],
};
const code = (id: string) => ({ a: '201', b: '202' })[id];

describe('folio accounts', () => {
  it('lists each covered room once', () => {
    expect(folioRoomIds(sharedStay)).toEqual(['a', 'b']);
  });

  it('finds the account carrying each kind of money', () => {
    expect(folioAccountOf(sharedStay, 'a', 'STAY')?.folio.id).toBe('stay');
    expect(folioAccountOf(sharedStay, 'a', 'SERVICE')?.folio.id).toBe('sa');
    expect(folioAccountOf(sharedStay, 'missing', 'STAY')).toBeNull();
    expect(coversRoom(sharedStay.folios[1]!, 'b')).toBe(false);
  });

  it.each([
    ['SHARED_ALL', sharedAll, 'all', null],
    ['SEPARATE', separate, 'fb', null],
    ['SHARED_STAY', sharedStay, 'stay', 'sb'],
  ])('shows a room of a %s booking its accounts', (_, data, stay, service) => {
    const shown = roomFolioAccounts(data, 'b');
    expect(shown.stay?.folio.id).toBe(stay);
    expect(shown.service?.folio.id ?? null).toBe(service);
  });

  it('still shows a room whose only account is its services', () => {
    const data = { folios: [account('sa', { a: ['SERVICE'] })] };
    expect(roomFolioAccounts(data, 'a')).toMatchObject({ stay: { folio: { id: 'sa' } }, service: null });
  });

  it('names an account by who pays what', () => {
    const title = (shown: FolioAccount) => folioAccountTitle(shown, code);
    expect(title(sharedAll.folios[0]!)).toEqual({ key: 'Chi phí cả đoàn' });
    expect(title(separate.folios[0]!)).toEqual({ key: 'Chi phí phòng {0}', values: ['201'] });
    expect(title(sharedStay.folios[0]!)).toEqual({ key: 'Tiền lưu trú của đoàn' });
    expect(title(sharedStay.folios[2]!)).toEqual({ key: 'Dịch vụ phòng {0}', values: ['202'] });
    expect(title(account('one', { a: ['STAY'] }))).toEqual({ key: 'Tiền lưu trú phòng {0}', values: ['201'] });
    expect(title(account('one', { z: both }))).toEqual({ key: 'Chi phí phòng {0}', values: ['—'] });
  });
});
