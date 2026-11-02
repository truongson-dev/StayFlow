import { useRef, useState } from 'react';
import type { BookingSource, RatePlan } from '@repo/entities/booking';
import { zonedInstant } from '@repo/shared/lib';

/**
 * One room line of the booking form. A line of a saved booking carries its `bookingRoomId`, the physical room it holds
 * and that room's code; a new line carries none of them and the backend assigns the room from the room type.
 */
export interface RoomLine {
  key: string;
  bookingRoomId?: string;
  roomTypeId: string;
  roomId?: string;
  roomCode: string | null;
  ratePlan: RatePlan;
}

/** What the booking form starts from: a blank new booking, or a saved booking as it stands. */
export interface BookingDraftValues {
  start: string;
  end: string;
  source: BookingSource;
  name: string;
  phone: string;
  email: string;
  /** Set while the booker is a saved guest; empty while the desk types a new person. */
  guestId: string;
  bookingForOther: boolean;
  stayingName: string;
  stayingPhone: string;
  rooms: Omit<RoomLine, 'key'>[];
  note: string;
  /** The code as typed; it counts only once applied. */
  voucher: string;
  /** The code the current quote is made with. */
  appliedVoucher: string;
}

/** The times of day a stay starts and ends at until staff change them: they may follow the chosen start date. */
export interface BookingDraftTimes {
  startTime: (start: string) => string;
  endTime: string;
}

type DraftState = Omit<BookingDraftValues, 'rooms'> & {
  /** `null` follows the default; staff typing a time replaces it. */
  startTime: string | null;
  endTime: string | null;
  rooms: RoomLine[];
};

/** A room line not chosen yet. */
export const BLANK_ROOM: Omit<RoomLine, 'key'> = { roomTypeId: '', roomCode: null, ratePlan: 'DAY' };

/** The code compared and sent in upper case, as vouchers are issued. */
export const voucherCodeOf = (value: string) => value.trim().toUpperCase();

/** The rooms of a draft as compared with the start, line keys aside. */
const roomsKey = (rooms: readonly Omit<RoomLine, 'key'>[]) =>
  JSON.stringify(
    rooms.map(({ bookingRoomId, roomTypeId, roomId, ratePlan }) => [bookingRoomId, roomTypeId, roomId, ratePlan]),
  );

/** State of the booking form shared by the new-booking and the edit drawers (the create form's fields). */
export function useBookingDraft(initial: BookingDraftValues, times: BookingDraftTimes) {
  const first = useRef(initial);
  const roomSequence = useRef(0);
  const newLine = (line: Omit<RoomLine, 'key'> = BLANK_ROOM): RoomLine => ({
    key: line.bookingRoomId ?? `room-${(roomSequence.current += 1)}`,
    ...line,
  });
  const [state, setState] = useState<DraftState>(() => ({
    ...initial,
    startTime: null,
    endTime: null,
    rooms: initial.rooms.map(newLine),
  }));
  const startTime = state.startTime ?? times.startTime(state.start);
  const endTime = state.endTime ?? times.endTime;
  const set = (patch: Partial<Omit<DraftState, 'rooms' | 'startTime' | 'endTime'>>) =>
    setState((current) => ({ ...current, ...patch }));
  const setRooms = (change: (rooms: RoomLine[]) => RoomLine[]) =>
    setState((current) => ({ ...current, rooms: change(current.rooms) }));
  const voucherDraft = voucherCodeOf(state.voucher);
  const unchangedStay =
    state.start === first.current.start &&
    state.end === first.current.end &&
    startTime === times.startTime(first.current.start) &&
    endTime === times.endTime;
  const sameRooms = roomsKey(state.rooms) === roomsKey(first.current.rooms);
  const { rooms, ...values } = state;
  return {
    ...values,
    startTime,
    endTime,
    rooms,
    voucherDraft,
    /** A typed code still needs "Áp dụng" (or "Bỏ mã") before it prices anything. */
    voucherUnapplied: voucherDraft !== state.appliedVoucher,
    /** Room, date or voucher input differs from the start: the stay would be priced again. */
    repriced: !unchangedStay || !sameRooms || state.appliedVoucher !== first.current.appliedVoucher,
    /** Any input differs from the start: there is unsaved input. */
    dirty:
      !unchangedStay ||
      !sameRooms ||
      state.appliedVoucher !== first.current.appliedVoucher ||
      state.voucher !== first.current.voucher ||
      state.source !== first.current.source ||
      state.name !== first.current.name ||
      state.phone !== first.current.phone ||
      state.email !== first.current.email ||
      state.guestId !== first.current.guestId ||
      state.bookingForOther !== first.current.bookingForOther ||
      state.stayingName !== first.current.stayingName ||
      state.stayingPhone !== first.current.stayingPhone ||
      state.note !== first.current.note,
    set,
    setStartTime: (value: string) => setState((current) => ({ ...current, startTime: value })),
    setEndTime: (value: string) => setState((current) => ({ ...current, endTime: value })),
    addRoom: () => setRooms((lines) => [...lines, newLine()]),
    removeRoom: (key: string) => setRooms((lines) => lines.filter((line) => line.key !== key)),
    editRoom: (key: string, change: Partial<Omit<RoomLine, 'key'>>) =>
      setRooms((lines) => lines.map((line) => (line.key === key ? { ...line, ...change } : line))),
    /** A room belongs to its type: another type is assigned again, going back to the saved type keeps the saved room. */
    setRoomType: (key: string, roomTypeId: string) =>
      setRooms((lines) =>
        lines.map((line) => {
          if (line.key !== key) return line;
          const saved = first.current.rooms.find((room) => room.bookingRoomId === key);
          const same = saved?.roomTypeId === roomTypeId;
          return {
            ...line,
            roomTypeId,
            roomId: same ? saved.roomId : undefined,
            roomCode: same ? saved.roomCode : null,
          };
        }),
      ),
  };
}
export type BookingDraft = ReturnType<typeof useBookingDraft>;

/** The stay of a draft as hotel-local instants, and whether it ends before it starts. */
export function draftStay(
  draft: Pick<BookingDraft, 'start' | 'end' | 'startTime' | 'endTime'>,
  timeZone: string,
): { checkIn: string; checkOut: string; outOfOrder: boolean } {
  const checkIn = draft.start && draft.startTime ? zonedInstant(draft.start, draft.startTime, timeZone) : '';
  const checkOut = draft.end && draft.endTime ? zonedInstant(draft.end, draft.endTime, timeZone) : '';
  return { checkIn, checkOut, outOfOrder: !!checkIn && !!checkOut && Date.parse(checkOut) <= Date.parse(checkIn) };
}
