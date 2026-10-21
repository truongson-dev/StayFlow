import { nativeReservationConsoleFixture } from './native-reservation-console-fixture.mjs';

/** Synthetic HTTP for both real desk apps; backend tests own encryption, authorization and audit evidence. */
export function guestIdentityFixture() {
  const fixture = nativeReservationConsoleFixture();
  fixture.rooms.splice(1);
  fixture.stays.splice(1);
  fixture.identity.permissionCodes = [
    'property.accommodation.read',
    'property.room.read',
    'property.floor.read',
    'property.room_type.read',
    'property.room_status.read',
    'reservation.reservation.read',
    'guest.identity.read',
    'guest.guest.update',
  ];
  fixture.hotel.pmsProfileId = 'EXTERNAL';
  fixture.stays[0].nativePms = false;
  fixture.stays[0].occupants[0].fullName = 'Nguyễn Minh An';
  const document = {
    id: 'person-1',
    guestId: 'profile',
    checkinGroupId: null,
    bookingId: 'group-booking',
    reservationId: 'stay-1',
    role: 'REPRESENTATIVE',
    ageGroup: 'ADULT',
    gender: 'male',
    nationality: 'VN',
    birthYear: 1992,
    purged: false,
    anonymised: false,
    purgeAfter: null,
    person: {
      fullName: 'Nguyễn Minh An',
      dateOfBirth: '1992-08-15',
      documentType: 'cccd',
      documentNumber: '050205003191',
      phone: '0901234567',
      email: null,
      address: '12 Hoa Mai, Đà Nẵng',
      relation: null,
    },
  };
  fixture.document = document;
  fixture.documentReads = 0;
  fixture.corrections = [];
  fixture.erasures = { attempts: 0, done: 0 };
  fixture.documentMode = 'normal';
  fixture.handle = async ({ path, method, request, json }) => {
    const reply = async (...args) => {
      await json(...args);
      return true;
    };
    if (path === '/api/guest/accommodations/hotel/identities/person-1') {
      fixture.documentReads++;
      if (fixture.documentMode === 'purged') return reply({ code: 'GUEST_IDENTITY_PURGED' }, 410);
      if (fixture.documentMode === 'denied') return reply({ code: 'GUEST_FORBIDDEN' }, 403);
      if (fixture.documentMode === 'unavailable') return reply({ code: 'GUEST_UNAVAILABLE' }, 503);
      return reply(document);
    }
    if (path === '/api/guest/accommodations/hotel/identities/person-1/correction' && method === 'PUT') {
      fixture.corrections.push(request.postDataJSON());
      if (fixture.documentMode === 'conflict') return reply({ code: 'GUEST_CONFLICT' }, 409);
      if (fixture.documentMode === 'purged') return reply({ code: 'GUEST_IDENTITY_PURGED' }, 410);
      const { person } = request.postDataJSON();
      document.person = { ...document.person, ...person };
      document.gender = person.gender;
      document.nationality = person.nationality;
      fixture.stays[0].occupants[0].fullName = person.fullName;
      return reply(document);
    }
    if (path === '/api/guest/accommodations/hotel/identities/person-1/sensitive' && method === 'DELETE') {
      fixture.erasures.attempts++;
      if (fixture.documentMode === 'erase-denied') return reply({ code: 'GUEST_FORBIDDEN' }, 403);
      // The stay is still open, so the server overwrites the data instead of deleting it.
      fixture.erasures.done++;
      Object.assign(document, {
        anonymised: true,
        person: {
          ...document.person,
          fullName: 'Ẩn danh',
          dateOfBirth: null,
          documentNumber: '000000000000',
          phone: '0000000000',
          address: 'Ẩn danh',
        },
      });
      fixture.stays[0].occupants[0].fullName = 'Ẩn danh';
      return reply(undefined, 204);
    }
    if (path.endsWith('/activities')) return reply({ items: [], nextCursor: null });
    if (path.endsWith('/staff/roster') || path.endsWith('/tasks') || path.endsWith('/guests'))
      return reply({ items: [], page: 0, size: 100, hasNext: false });
    if (path.includes('/configuration/')) return reply({ values: [] });
    return false;
  };
  return fixture;
}
