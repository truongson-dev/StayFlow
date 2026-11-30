import { describe, expect, it } from 'vitest';
import { consoleOnboardingSteps } from './onboarding';
import { hotelNavigation, navigationFor } from './navigation';

const receptionPermissions = [
  'reservation.reservation.read',
  'booking.booking.read',
  'property.room.read',
  'property.room_status.read',
  'booking.stay.check_in',
  'guest.checkin_group.read',
  'reservation.qr.generate',
  'booking.stay.check_out',
  'inventory.service_order.read',
  'billing.folio.read',
  'billing.folio.adjust',
  'billing.payment.create',
];
const receptionNavigation = navigationFor('STAFF', undefined, { permissions: receptionPermissions, native: true });
describe('Console contextual onboarding', () => {
  it('covers the complete reception journey in four chapters with read-only examples', () => {
    const steps = consoleOnboardingSteps('STAFF', receptionNavigation, { permissions: receptionPermissions });
    expect(steps).toHaveLength(17);
    expect(new Set(steps.map((step) => step.chapter?.id)).size).toBe(4);
    expect(steps.map((step) => step.id)).toEqual([
      'console:reception-workspace',
      'console:reception-today',
      'console:reception-booking-stay',
      'console:reception-find',
      'console:reception-receive',
      'console:reception-room',
      'console:reception-guests',
      'console:reception-confirm',
      'console:reception-qr',
      'console:reception-stay-detail',
      'console:reception-service',
      'console:reception-folio',
      'console:reception-inspection',
      'console:reception-result',
      'console:reception-extras',
      'console:reception-bill',
      'console:help',
    ]);
    expect(steps.find((step) => step.id === 'console:reception-result')?.example?.rows).toContainEqual({
      label: 'Người quyết định phí',
      value: 'Lễ tân',
    });
    expect(
      steps.every((step) => !step.destination || receptionNavigation.some((nav) => nav.path === step.destination)),
    ).toBe(true);
    expect(steps.every((step) => !step.destination?.includes('?') && !step.destination?.endsWith('/create'))).toBe(
      true,
    );
  });
  it('does not teach denied writes even when the stay list is readable', () => {
    const permissions = ['reservation.reservation.read'];
    const steps = consoleOnboardingSteps('STAFF', navigationFor('STAFF', undefined, { permissions, native: true }), {
      permissions,
    });
    expect(
      steps.some((step) => /receive|room$|guests|confirm|qr|inspection|result|extras|bill|folio|service/.test(step.id)),
    ).toBe(false);
    expect(steps.map((step) => step.id)).toContain('console:reception-stay-detail');
  });
  it('filters fees, QR, service and payment independently from checkout permission', () => {
    const permissions = ['reservation.reservation.read', 'booking.stay.check_out', 'billing.folio.read'];
    const steps = consoleOnboardingSteps('STAFF', receptionNavigation, { permissions });
    expect(steps.some((step) => step.id === 'console:reception-result')).toBe(true);
    expect(steps.some((step) => step.id === 'console:reception-folio')).toBe(true);
    expect(steps.some((step) => /extras|bill$|qr$|service$/.test(step.id))).toBe(false);
  });
  it('offers management chapters for Owners and Managers rather than the arrival wizard', () => {
    const permissions = [
      ...hotelNavigation.flatMap((entry) =>
        typeof entry.permission === 'string' ? [entry.permission] : entry.permission,
      ),
      'staff.account.read',
      'property.accommodation.read',
    ];
    const ownerNav = navigationFor('OWNER', undefined, { permissions, native: true });
    const steps = consoleOnboardingSteps('OWNER', ownerNav, { permissions });
    expect(steps.length).toBeGreaterThanOrEqual(10);
    // The Owner's plan page has the three tabs and no catalog, so the tour points at the tabs.
    expect(steps.find((step) => step.id === 'console:owner-plans')?.targetId).toBe('console:subscription-tabs');
    const manager = consoleOnboardingSteps(
      'STAFF',
      navigationFor('STAFF', undefined, { permissions, native: true, roleCodes: ['manager'] }),
      { permissions, manager: true },
    );
    expect(manager.some((step) => step.id.startsWith('console:reception-'))).toBe(false);
    expect(manager.some((step) => step.id === 'console:owner-plans')).toBe(false);
  });
  it('uses the Agency membership authority rather than guessing member creation rights', () => {
    const permissions = [
      'admin.client.read',
      'admin.client.update',
      'admin.communication.read',
      'admin.communication.send',
      'admin.access.read',
      'admin.permission.read',
    ];
    const navigation = navigationFor('AGENCY', permissions);
    const adminSteps = consoleOnboardingSteps('AGENCY', navigation, { permissions, agencyCanManageMembers: true });
    expect(adminSteps.length).toBeGreaterThanOrEqual(10);
    expect(adminSteps.some((step) => step.id === 'console:agency-create-account')).toBe(true);
    expect(
      consoleOnboardingSteps('AGENCY', navigation, { permissions }).some(
        (step) => step.id === 'console:agency-create-account',
      ),
    ).toBe(false);
    expect(
      consoleOnboardingSteps('AGENCY', navigationFor('AGENCY', []), { permissions: [] }).some((step) =>
        /mention|attachment|select-plan|permissions/.test(step.id),
      ),
    ).toBe(false);
  });
  it('covers Admin catalog, QR, entitlements and update policies without teaching denied QR edits', () => {
    const permissions = ['admin.agency.update', 'admin.permission.read', 'admin.access.read'];
    const steps = consoleOnboardingSteps('ADMIN', navigationFor('ADMIN', permissions), { permissions });
    expect(steps.length).toBeGreaterThanOrEqual(10);
    expect(steps.map((step) => step.id)).toContain('console:admin-payment-qr');
    expect(
      consoleOnboardingSteps('ADMIN', navigationFor('ADMIN', []), { permissions: [] }).some(
        (step) => step.id === 'console:admin-payment-qr',
      ),
    ).toBe(false);
  });
  it('falls back to account help when all destinations are removed', () => {
    expect(consoleOnboardingSteps('STAFF', []).map((step) => step.id)).toEqual(['console:help']);
  });
});
