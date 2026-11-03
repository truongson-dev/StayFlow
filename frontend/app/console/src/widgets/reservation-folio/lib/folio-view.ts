import { folioAccountTitle, type FolioAccount, type FolioMoneyLine } from '@repo/entities/folio';
import { daysBetween, formatMoney, formatZonedDate, zonedDate } from '@repo/shared/lib';
import type { Translate } from '@/shared/i18n';
import { paymentMethodLabels } from '@/shared/lib';

/** What the money screens read about a room; its stay may still be loading or out of reach. */
export interface FolioRoom {
  roomCode: string;
  checkIn: string;
  checkOut: string;
}
export type FolioRoomLookup = (reservationId: string) => FolioRoom | undefined;

const UNKNOWN = '—';

/** The account's one name in the reader's language. */
export function accountTitle(account: FolioAccount, roomOf: FolioRoomLookup, t: Translate) {
  const { key, values = [] } = folioAccountTitle(account, (id) => roomOf(id)?.roomCode);
  return t(key, ...values);
}

/** `02/11 – 04/11`: the days a set of rooms stays, earliest arrival to latest departure. */
export function stayDates(rooms: readonly FolioRoom[], intl: string, timeZone: string) {
  if (rooms.length === 0) return '';
  const arrivals = rooms.map((room) => room.checkIn).sort();
  const departures = rooms.map((room) => room.checkOut).sort();
  return `${formatZonedDate(arrivals[0]!, intl, timeZone, false)} – ${formatZonedDate(departures.at(-1)!, intl, timeZone, false)}`;
}

export interface FolioLineView {
  id: string;
  date: string;
  title: string;
  detail?: string;
  room: string;
  amount: string;
  tone: 'in' | 'out' | 'plain';
}

/** Words for one money line. The `amount` stays signed the way the entity adds it up; only the words are chosen here. */
export function folioLineView(
  line: FolioMoneyLine,
  {
    account,
    accountOf,
    roomOf,
    timeZone,
    intl,
    t,
  }: {
    account: FolioAccount;
    accountOf: (folioId: string) => FolioAccount | undefined;
    roomOf: FolioRoomLookup;
    timeZone: string;
    intl: string;
    t: Translate;
  },
): FolioLineView {
  const code = (reservationId: string) => roomOf(reservationId)?.roomCode ?? UNKNOWN;
  /** A receipt names its room, or the whole group of a folio shared by several rooms. */
  const roomOfMoney = (reservationId?: string | null) => {
    const named = reservationId ?? (account.rooms.length === 1 ? account.rooms[0]?.reservationId : undefined);
    return named ? code(named) : t('Cả đoàn');
  };
  const date = formatZonedDate(line.at, intl, timeZone, false);
  const signed = formatMoney(Math.abs(line.amount), intl);
  const base = { id: line.id, date };
  if (line.kind === 'charge') {
    const { charge } = line;
    const stay = charge.type === 'ROOM' ? roomOf(charge.originReservationId) : undefined;
    const nights = stay ? daysBetween(zonedDate(stay.checkIn, timeZone), zonedDate(stay.checkOut, timeZone)) : 0;
    return {
      ...base,
      date: stay ? stayDates([stay], intl, timeZone) : date,
      title: stay && nights > 0 ? t('Tiền phòng · {0} đêm', nights) : charge.description,
      room: code(charge.originReservationId),
      amount: line.amount < 0 ? `−${signed}` : signed,
      tone: 'plain',
    };
  }
  if (line.kind === 'payment') {
    const { payment } = line;
    const out = payment.kind === 'REFUND';
    return {
      ...base,
      title: t(
        out
          ? payment.debtId
            ? 'Giảm công nợ'
            : 'Hoàn tiền'
          : payment.method === 'DIRECT_BILL'
            ? 'Chuyển cho bên khác trả'
            : 'Thanh toán',
      ),
      detail: [
        `${t(paymentMethodLabels[payment.method] ?? payment.method)} · ${t(out ? 'Tiền ra' : 'Tiền vào')}`,
        payment.reference,
        payment.note,
      ]
        .filter(Boolean)
        .join(' · '),
      room: roomOfMoney(payment.reservationId),
      amount: out ? `−${signed}` : `+${signed}`,
      tone: out ? 'out' : 'in',
    };
  }
  const other = accountOf(line.otherFolioId);
  const incoming = line.amount > 0;
  return {
    ...base,
    title: incoming
      ? t('Chuyển từ cọc đoàn')
      : other
        ? t('Chuyển sang {0}', accountTitle(other, roomOf, t))
        : t('Chuyển sang chi phí khác'),
    room: roomOfMoney(),
    amount: incoming ? `+${signed}` : `−${signed}`,
    tone: incoming ? 'in' : 'out',
  };
}
