import { describe, expect, it } from 'vitest';
import type { BookingDetail } from '@repo/entities/booking';
import { bookedGuestPerson } from './booked-guest';
import {
  emptyPerson,
  manualOccupant,
  toCheckInPerson,
  personStarted,
  withNationality,
  type ManualPerson,
} from '../manual-person';

const booker = { guestId: 'g-booker', fullName: 'Hoàng Quốc Việt', phone: '0901234567', erased: false };
const staying = { guestId: 'g-staying', fullName: 'Trần Thị Mai', phone: null, erased: false };
const today = '2026-11-01';
const waiting = [{ occupants: [] }, { occupants: [] }] as unknown as BookingDetail['rooms'];
const seated = (guestId: string) =>
  [{ occupants: [{ guestId }] }, { occupants: [] }] as unknown as BookingDetail['rooms'];
const typedAfterBooking = (person: ManualPerson) =>
  toCheckInPerson(manualOccupant('k', { ...person, dateOfBirth: '1990-01-01', address: '12 Lê Lợi, Đà Nẵng' }, today));

describe('bookedGuestPerson', () => {
  it('fills the booker name and phone and keeps the profile', () => {
    const person = bookedGuestPerson({ booker, rooms: waiting })!;
    expect(person).toMatchObject({ fullName: 'Hoàng Quốc Việt', phone: '0901234567' });
    expect(person.profile).toEqual({ guestId: 'g-booker', fullName: 'Hoàng Quốc Việt' });
  });

  it('prefers the staying guest of a booking made for someone else', () => {
    const person = bookedGuestPerson({ booker, stayingGuest: staying, rooms: waiting })!;
    expect(person.profile?.guestId).toBe('g-staying');
    expect(person.phone).toBe('');
  });

  it('fills nothing for a profile without a name or for no booking', () => {
    expect(bookedGuestPerson({ booker: { ...booker, fullName: null }, rooms: waiting })).toBeNull();
    expect(bookedGuestPerson({ booker: { ...booker, fullName: '  ' }, rooms: waiting })).toBeNull();
    expect(bookedGuestPerson(undefined)).toBeNull();
  });

  it('sends the profile while the name is unchanged, ignoring surrounding spaces', () => {
    const person = bookedGuestPerson({ booker, rooms: waiting })!;
    expect(typedAfterBooking(person)).toMatchObject({ guestId: 'g-booker', fullName: 'Hoàng Quốc Việt' });
    expect(typedAfterBooking({ ...person, fullName: ' Hoàng Quốc Việt ' })).toHaveProperty('guestId', 'g-booker');
  });

  it('drops the profile as soon as the name differs, with no fuzzy matching', () => {
    const person = bookedGuestPerson({ booker, rooms: waiting })!;
    expect(typedAfterBooking({ ...person, fullName: 'Hoàng Quốc Việt B' })).not.toHaveProperty('guestId');
    expect(typedAfterBooking({ ...person, fullName: 'hoàng quốc việt' })).not.toHaveProperty('guestId');
    expect(typedAfterBooking({ ...person, fullName: 'Nguyễn Văn An' })).not.toHaveProperty('guestId');
  });

  it('is not an unsaved draft until something is changed', () => {
    const person = bookedGuestPerson({ booker, rooms: waiting })!;
    expect(personStarted(person)).toBe(true);
    expect(personStarted(person, person)).toBe(false);
    expect(personStarted({ ...person, address: 'x' }, person)).toBe(true);
  });

  it('opens the first room only, so the next room does not reuse the first person', () => {
    expect(bookedGuestPerson({ booker, rooms: seated('g-booker') })).toBeNull();
    expect(bookedGuestPerson({ booker, rooms: seated('g-booker') }, { id: 'g-booker', nationality: 'KR' })).toBeNull();
    expect(bookedGuestPerson({ booker, stayingGuest: staying, rooms: seated('g-staying') })).toBeNull();
    // Whoever sits there: the first room may have gone to someone other than the guest the booking names.
    expect(bookedGuestPerson({ booker, rooms: seated('somebody-else') })).toBeNull();
  });

  it('adds the nationality, with the documents it accepts, from that guest’s own profile only', () => {
    const korean = bookedGuestPerson({ booker, rooms: waiting }, { id: 'g-booker', nationality: 'KR' })!;
    expect(korean).toEqual({
      ...withNationality(emptyPerson(), 'KR'),
      fullName: 'Hoàng Quốc Việt',
      phone: '0901234567',
      profile: { guestId: 'g-booker', fullName: 'Hoàng Quốc Việt' },
    });
    expect(bookedGuestPerson({ booker, rooms: waiting }, { id: 'g-other', nationality: 'KR' })!.nationality).toBe('VN');
    expect(bookedGuestPerson({ booker, rooms: waiting }, { id: 'g-booker', nationality: null })!.nationality).toBe(
      'VN',
    );
  });
});
