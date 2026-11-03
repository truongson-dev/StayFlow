import { describe, expect, it } from 'vitest';
import {
  canOpenHotelLink,
  hotelSettingsPath,
  ownerWorkspaceHotel,
  readsStaffHotel,
  requestedHotelFromSearch,
} from './hotel-handoff';
import { bookingIdFromPath } from './business-day-navigation';
import { reservationIdFromPath } from './reservation-navigation';

describe('Console management handoff scope', () => {
  it('preserves existing opaque record routes and reads only the hotel scope from query', () => {
    for (const [base, parse] of [
      ['/hotel/bookings', bookingIdFromPath],
      ['/hotel/reservations', reservationIdFromPath],
    ] as const) {
      const url = new URL(
        `${base}/${encodeURIComponent('record/a b')}?accommodationId=hotel%2Fa`,
        'https://console.test',
      );
      expect(parse(url.pathname)).toBe('record/a b');
      expect(requestedHotelFromSearch(url.pathname, url.searchParams)).toBe('hotel/a');
    }
    expect(requestedHotelFromSearch('/account', new URLSearchParams('accommodationId=hotel'))).toBeUndefined();
    expect(requestedHotelFromSearch('/hotel/bookings', new URLSearchParams())).toBeUndefined();
  });

  it('rejects empty or ambiguous scope rather than falling back to another hotel', () => {
    for (const search of ['accommodationId=', 'accommodationId=+', 'accommodationId=a&accommodationId=b']) {
      expect(requestedHotelFromSearch('/hotel/reservations/stay', new URLSearchParams(search))).toBeNull();
      expect(canOpenHotelLink(null, { type: 'OWNER' }, [{ id: 'a' }])).toBe(false);
    }
  });

  it('permits only the Staff session hotel or a hotel in the Owner authorized collection', () => {
    expect(canOpenHotelLink('a', { type: 'STAFF', accommodationId: 'a' }, [])).toBe(true);
    expect(canOpenHotelLink('b', { type: 'STAFF', accommodationId: 'a' }, [{ id: 'b' }])).toBe(false);
    expect(canOpenHotelLink('b', { type: 'OWNER' }, [{ id: 'a' }, { id: 'b' }])).toBe(true);
    expect(canOpenHotelLink('foreign', { type: 'OWNER' }, [{ id: 'a' }])).toBe(false);
    for (const type of ['ADMIN', 'AGENCY', 'GUEST']) expect(canOpenHotelLink('a', { type }, [{ id: 'a' }])).toBe(false);
    expect(canOpenHotelLink(undefined, { type: 'STAFF', accommodationId: 'a' }, [])).toBe(true);
  });

  it('resolves the common settings entrance without changing identity or other routes', () => {
    expect(hotelSettingsPath('/hotel/settings', true)).toBe('/owner/settings');
    expect(hotelSettingsPath('/hotel/settings', false)).toBe('/hotel/settings');
    expect(hotelSettingsPath('/hotel/bookings/a', true)).toBe('/hotel/bookings/a');
  });
});

describe('Workspace hotel decisions', () => {
  const hotels = [{ id: 'a' }, { id: 'b/c' }, { id: 'd' }];
  const open = (route: string, chosen = '') => {
    const url = new URL(route, 'https://console.test');
    return ownerWorkspaceHotel(hotels, url.pathname, url.searchParams, chosen)?.id;
  };

  it('opens the linked hotel, else the ticket route hotel, else the chosen one, else the first', () => {
    expect(open('/hotel/bookings?accommodationId=d')).toBe('d');
    expect(open('/hotel/bookings?accommodationId=unknown', 'd')).toBeUndefined();
    expect(open(`/owner/tickets/${encodeURIComponent('b/c')}/t-1`)).toBe('b/c');
    expect(open(`/owner/tickets/inbox/${encodeURIComponent('b/c')}`)).toBe('b/c');
    expect(open('/owner/dashboard', 'd')).toBe('d');
    expect(open('/owner/dashboard')).toBe('a');
    expect(ownerWorkspaceHotel(undefined, '/owner/dashboard', null, '')).toBeUndefined();
  });

  it('reads the Staff hotel record only with its right', () => {
    expect(readsStaffHotel({ permissionCodes: ['property.accommodation.read'] })).toBe(true);
    expect(readsStaffHotel({ permissionCodes: [] })).toBe(false);
    expect(readsStaffHotel(undefined)).toBe(false);
  });
});
