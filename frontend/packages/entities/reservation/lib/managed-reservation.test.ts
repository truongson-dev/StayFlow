import { describe, expect, it } from 'vitest';
import { managedOccupantLabel, managedReservationTiming, managedReservationGuestLabel } from '../index';

describe('managed reservation presentation facts', () => {
  const person = { identityId: 'one', guestId: null, ageGroup: 'ADULT' as const, isPrimary: true };
  const scope = { today: '2026-10-22', timeZone: 'Asia/Ho_Chi_Minh' };
  it('groups departures in the hotel day, not the device day', () => {
    expect(
      managedReservationTiming({ status: 'IN_HOUSE', checkOut: '2026-10-21T18:00:00Z', overdue: false }, scope),
    ).toEqual({ kind: 'due-out', departureDate: '2026-10-22' });
  });
  it('keeps server overdue authoritative and departed rooms terminal', () => {
    expect(
      managedReservationTiming({ status: 'IN_HOUSE', checkOut: '2026-10-23T05:00:00Z', overdue: true }, scope).kind,
    ).toBe('overdue');
    expect(
      managedReservationTiming({ status: 'CHECKED_OUT', checkOut: '2026-10-21T05:00:00Z', overdue: true }, scope).kind,
    ).toBe('checked-out');
  });
  it('never substitutes another occupant for a hidden primary name', () => {
    const people = [
      { identityId: 'one', guestId: null, ageGroup: 'ADULT' as const, isPrimary: true, fullName: null, erased: false },
      {
        identityId: 'two',
        guestId: null,
        ageGroup: 'ADULT' as const,
        isPrimary: false,
        fullName: 'Other person',
        erased: false,
      },
    ];
    expect(managedReservationGuestLabel({ occupants: people })).toEqual({
      name: null,
      missing: { key: 'Khách lưu trú' },
    });
  });
  it('says a deleted person is erased for every viewer, and a hidden name only for one without permission', () => {
    const erased = { fullName: null, erased: true };
    const hidden = { fullName: 'Lan', erased: false };
    expect(managedReservationGuestLabel({ occupants: [{ ...person, ...erased }] }, true)).toEqual({
      name: null,
      missing: { key: 'Đã xóa' },
    });
    expect(managedReservationGuestLabel({ occupants: [{ ...person, ...erased }] }, false)).toEqual({
      name: null,
      missing: { key: 'Đã xóa' },
    });
    expect(managedReservationGuestLabel({ occupants: [{ ...person, ...hidden }] }, false)).toEqual({
      name: null,
      missing: { key: 'Khách lưu trú' },
    });
    expect(managedReservationGuestLabel({ occupants: [{ ...person, ...hidden }] }, true)).toEqual({ name: 'Lan' });
  });
  it("labels any occupant with the caller's own wording for a name nobody may read", () => {
    const hiddenLabel = { key: 'Khách lưu trú {0}', values: [2] };
    expect(managedOccupantLabel({ fullName: 'Lan', erased: false }, false, hiddenLabel)).toEqual({
      name: null,
      missing: hiddenLabel,
    });
    expect(managedOccupantLabel({ fullName: null, erased: true }, false, hiddenLabel).missing).toEqual({
      key: 'Đã xóa',
    });
    expect(managedOccupantLabel(undefined, true, hiddenLabel).missing).toEqual(hiddenLabel);
  });
});
