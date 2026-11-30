import type { ManagedReservation } from '@repo/entities/reservation';

export type StayDetailStatus = 'in-house' | 'checked-out';
export interface StayDetailGuest {
  id: string;
  fullName: string | null;
  erased: boolean;
  ageGroup: 'ADULT' | 'CHILD' | null;
  isPrimary: boolean;
}
/** One stay as the desk shows it. */
export interface StayDetail {
  id: string;
  code: string;
  roomCode: string;
  roomTypeName: string | null;
  status: StayDetailStatus;
  checkIn: string;
  checkOut: string;
  overdue: boolean;
  guests: StayDetailGuest[];
}

export function stayDetail(stay: ManagedReservation): StayDetail {
  return {
    id: stay.id,
    code: stay.code,
    roomCode: stay.roomCode,
    roomTypeName: stay.roomTypeName || null,
    status: stay.status === 'IN_HOUSE' ? 'in-house' : 'checked-out',
    checkIn: stay.checkIn,
    checkOut: stay.checkOut,
    overdue: stay.overdue,
    guests: stay.occupants.map((person) => ({
      id: person.identityId,
      fullName: person.fullName,
      erased: person.erased,
      ageGroup: person.ageGroup,
      isPrimary: person.isPrimary,
    })),
  };
}
