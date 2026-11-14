import { describe, expect, it } from 'vitest';
import { NATIVE_PMS_PROFILE_ID } from '@repo/entities/property';
import { moneyAccess } from './money-access';

const granted = { canReadCash: true, canReadDebts: true, canReadRevenue: true };
const none = { canReadCash: false, canReadDebts: false, canReadRevenue: false };

describe('money access on Home and the cash screen', () => {
  it('keeps the granted permissions in a native StayFlow hotel', () => {
    expect(moneyAccess({ pmsProfileId: NATIVE_PMS_PROFILE_ID }, granted)).toEqual(granted);
    expect(
      moneyAccess(
        { pmsProfileId: NATIVE_PMS_PROFILE_ID },
        { canReadCash: true, canReadDebts: false, canReadRevenue: false },
      ),
    ).toEqual({
      canReadCash: true,
      canReadDebts: false,
      canReadRevenue: false,
    });
  });
  it('withholds cash, debts and revenue in an external-PMS hotel even when the role holds the permissions', () => {
    expect(moneyAccess({ pmsProfileId: 'EXTERNAL' }, granted)).toEqual(none);
  });
  it('withholds cash, debts and revenue until the accommodation has loaded, so an external hotel never flashes them', () => {
    expect(moneyAccess(undefined, granted)).toEqual(none);
    expect(moneyAccess(null, granted)).toEqual(none);
  });
  it('never grants what the role lacks, even in a native hotel', () => {
    expect(moneyAccess({ pmsProfileId: NATIVE_PMS_PROFILE_ID }, none)).toEqual(none);
  });
});
