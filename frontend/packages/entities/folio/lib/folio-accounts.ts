import type { Message } from '@repo/shared/i18n';
import type { BookingFolios, FolioAccount, FolioMoneyKind } from '../model/booking-folios.schema';

/** The rooms these accounts cover, each once, in the order the backend lists them. */
export const folioRoomIds = (data: Pick<BookingFolios, 'folios'>) => [
  ...new Set(data.folios.flatMap((account) => account.rooms.map((room) => room.reservationId))),
];

export const coversRoom = (account: FolioAccount, reservationId: string) =>
  account.rooms.some((room) => room.reservationId === reservationId);

/** The account carrying this kind of a room's money; covers decide, because a given-up room can outlive `mode`. */
export const folioAccountOf = (
  data: Pick<BookingFolios, 'folios'>,
  reservationId: string,
  kind: FolioMoneyKind,
): FolioAccount | null =>
  data.folios.find((account) =>
    account.rooms.some((room) => room.reservationId === reservationId && room.kinds.includes(kind)),
  ) ?? null;

/** Accounts the desk meets for one room: the stay, then services when they sit on an account of their own. */
export function roomFolioAccounts(data: Pick<BookingFolios, 'folios'>, reservationId: string) {
  const service = folioAccountOf(data, reservationId, 'SERVICE');
  const stay = folioAccountOf(data, reservationId, 'STAY') ?? service;
  return { stay, service: service && service.folio.id !== stay?.folio.id ? service : null };
}

/** The one name of an account: who pays what, from the rooms and the money it covers. */
export function folioAccountTitle(
  account: FolioAccount,
  roomCode: (reservationId: string) => string | undefined,
): Message {
  const carries = (kind: FolioMoneyKind) => account.rooms.some((room) => room.kinds.includes(kind));
  const [only, ...others] = account.rooms;
  if (!only || others.length > 0) return { key: carries('SERVICE') ? 'Chi phí cả đoàn' : 'Tiền lưu trú của đoàn' };
  const values = [roomCode(only.reservationId) ?? '—'];
  if (!carries('STAY')) return { key: 'Dịch vụ phòng {0}', values };
  return { key: carries('SERVICE') ? 'Chi phí phòng {0}' : 'Tiền lưu trú phòng {0}', values };
}
