/** Browser fixtures keep duty separate from credentials, matching StaffController's current-duty response. */
export function staffDutyFixture(identity, startedAt, expectedEndAt) {
  return {
    shift: identity.roleCodes.includes('manager')
      ? null
      : {
          id: 'shift',
          staffId: identity.id,
          accommodationId: identity.accommodationId,
          startedAt,
          expectedEndAt,
          endedAt: null,
        },
    serverTime: new Date().toISOString(),
    durationOptions: [4, 8, 12],
  };
}

/** Fixture access metadata follows the migration's operational domains; PostgreSQL tests verify actual authorization. */
export function staffAccessFixture(identity) {
  return {
    ...identity,
    revision: 1,
    delegatablePermissionCodes: [],
    requiresWorkShiftCodes:
      identity.type !== 'STAFF' || identity.roleCodes.includes('manager')
        ? []
        : identity.permissionCodes.filter(
            (code) =>
              /^(booking|billing|finance|inventory|pricing|property|reservation|task|einvoice|configuration)\./.test(
                code,
              ) && !/\.(read|monitor|export)$/.test(code),
          ),
  };
}
