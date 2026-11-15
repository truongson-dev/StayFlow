import { describe, expect, it } from 'vitest';
import { hasScanCheckinAccess } from './scan-checkin-access';

const permissionCodes = ['booking.booking.read', 'guest.checkin_group.read', 'booking.stay.check_in'];
const receptionist = {
  type: 'STAFF',
  id: 'staff',
  accommodationId: 'hotel',
  revision: 1,
  roleCodes: ['receptionist'],
  permissionCodes,
  delegatablePermissionCodes: [],
};

describe('scan check-in tab access', () => {
  it('opens for a receptionist holding the booking and check-in permissions, whatever the hotel PMS mode', () => {
    expect(hasScanCheckinAccess(receptionist)).toBe(true);
  });
  it.each(permissionCodes)('stays hidden without %s', (missing) => {
    const access = { ...receptionist, permissionCodes: permissionCodes.filter((code) => code !== missing) };
    expect(hasScanCheckinAccess(access)).toBe(false);
  });
  it('stays hidden for a role other than receptionist even with every permission', () => {
    expect(hasScanCheckinAccess({ ...receptionist, roleCodes: ['manager'] })).toBe(false);
    expect(hasScanCheckinAccess({ ...receptionist, roleCodes: [] })).toBe(false);
  });
  it('stays hidden until access is loaded', () => {
    expect(hasScanCheckinAccess(undefined)).toBe(false);
    expect(hasScanCheckinAccess(null)).toBe(false);
  });
});
