import type { TapeChartRoom, TapeChartSegment, TapeChartTone } from '@di/ui';
import {
  isOverdueStay,
  groupUnassignedBookings,
  tapeCheckOutDate,
  tapeGuestLabel,
  tapeOutOfOrder,
  tapeSegmentId,
  tapeShortCode,
  tapeShortName,
  tapeStatus,
  type TapeChart as TapeChartData,
  type TapeChartSegment as TapeSegment,
  type TapeChartReservationSegment,
  type TapeStatus,
} from '@repo/entities/booking';
import type { Message } from '@/shared/i18n';
import { zonedDate } from '@repo/shared/lib';

/** How each state a stay is drawn in reads on the chart; the chart itself knows only these tones. */
export const tapeStatusTone: Readonly<Record<TapeStatus, TapeChartTone>> = {
  HOLD: 'tentative',
  CONFIRMED: 'upcoming',
  CHECKED_IN: 'active',
  CHECKED_OUT: 'finished',
};

/** The hotel day the board is on and the current instant, for the stays still in house past their check-out. */
export interface TapeClock {
  today: string;
  now: Date;
}

/**
 * A stay's check-in and check-out instants become business dates of the hotel. The bar is labelled by its room's
 * guest (C01, `tapeGuestLabel`): the booker is marked as such, and a missing name is said so, muted, beside the code.
 * An in-house stay past its check-out keeps its room through today until it is checked out, marked "Quá giờ trả
 * phòng" beside its code (R6-web-03, OPERA due out / overdue). A one-night bar, too narrow for both, reads the short
 * name and the code's number ("Đ.T. Hà", "#0074"); the tooltip keeps the whole name and code (R7-11).
 */
export function tapeSegment(
  segment: TapeSegment,
  timeZone: string,
  message: (value: Message) => string,
  clock: TapeClock,
): TapeChartSegment | null {
  const status = tapeStatus(segment);
  if (!status) return null;
  const guest = tapeGuestLabel(segment);
  const overdue = isOverdueStay(segment, clock.now);
  return {
    id: tapeSegmentId(segment),
    ...(guest.name === null
      ? { label: message(guest.missing), unnamed: true }
      : { label: guest.name, shortLabel: tapeShortName(guest.name), note: message(guest.role) }),
    detail: overdue ? `${segment.code} · ${message({ key: 'Quá giờ trả phòng' })}` : segment.code,
    ...(overdue ? { attention: message({ key: 'Quá giờ trả phòng' }) } : {}),
    shortDetail: tapeShortCode(segment.code),
    checkIn: zonedDate(segment.checkIn, timeZone),
    checkOut: tapeCheckOutDate(segment, timeZone, clock.today, clock.now),
    tone: tapeStatusTone[status],
  };
}

export interface CalendarRoom extends TapeChartRoom {
  roomTypeId: string;
}

export type TapeDestination =
  { kind: 'booking'; bookingId: string } | { kind: 'reservation'; reservationId: string } | { kind: 'static' };

export interface TapeBoard {
  rooms: CalendarRoom[];
  unassigned: (TapeChartSegment & { roomTypeIds: readonly string[] })[];
  /** Real business target for an actionable bar; anonymous occupancy has no navigable identity. */
  targetOf: ReadonlyMap<string, TapeDestination>;
}

/**
 * Active rooms in the backend order with their drawable stays and out-of-order blocks (R5-20), plus stays not
 * assigned to a room yet.
 */
export function tapeBoard(
  data: TapeChartData,
  timeZone: string,
  labels: { message: (value: Message) => string; roomType: (id: string) => string | undefined },
  clock: TapeClock,
): TapeBoard {
  const targetOf = new Map<string, TapeDestination>();
  const segments = (items: readonly TapeSegment[]) =>
    items.flatMap((item) => {
      const segment = tapeSegment(item, timeZone, labels.message, clock);
      if (!segment) return [];
      targetOf.set(segment.id, { kind: 'booking', bookingId: item.bookingId });
      return [segment];
    });
  const nativeSegment = (item: TapeChartReservationSegment, roomId: string, index: number): TapeChartSegment => {
    const guest = tapeGuestLabel({
      guestName: item.guestName,
      guestNameSource: item.guestNameSource === 'ANONYMISED' ? 'ANONYMISED' : 'OCCUPANT',
    });
    const id = `reservation:${roomId}:${item.reservationId ?? `anonymous:${index}`}@${item.checkIn}`;
    const overdue = isOverdueStay(item, clock.now);
    targetOf.set(
      id,
      item.reservationId ? { kind: 'reservation', reservationId: item.reservationId } : { kind: 'static' },
    );
    return {
      id,
      ...(guest.name === null
        ? { label: labels.message(guest.missing), unnamed: true }
        : { label: guest.name, shortLabel: tapeShortName(guest.name), note: labels.message(guest.role) }),
      ...(item.code ? { detail: item.code, shortDetail: item.code } : {}),
      ...(overdue ? { attention: labels.message({ key: 'Quá giờ trả phòng' }) } : {}),
      checkIn: zonedDate(item.checkIn, timeZone),
      checkOut: tapeCheckOutDate(item, timeZone, clock.today, clock.now),
      tone: tapeStatusTone[item.roomStatus === 'IN_HOUSE' ? 'CHECKED_IN' : 'CHECKED_OUT'],
      readOnly: !item.reservationId,
    };
  };
  return {
    rooms: data.rooms
      .filter((room) => room.isActive || room.segments.length > 0 || room.reservationSegments.length > 0)
      .map((room) => ({
        id: room.roomId,
        roomTypeId: room.roomTypeId,
        code: room.roomCode,
        typeLabel: labels.roomType(room.roomTypeId),
        segments: [
          ...segments(room.segments),
          ...room.reservationSegments.map((item, index) => nativeSegment(item, room.roomId, index)),
        ],
        outOfOrder: tapeOutOfOrder(room, timeZone),
      })),
    unassigned: groupUnassignedBookings(data.unassigned).map((group) => {
      const first = group.segments[0]!;
      const segment = tapeSegment(first, timeZone, labels.message, clock)!;
      targetOf.set(group.id, { kind: 'booking', bookingId: first.bookingId });
      return { ...segment, id: group.id, roomTypeIds: group.segments.map((item) => item.roomTypeId) };
    }),
    targetOf,
  };
}
