import { describe, expect, it } from 'vitest';
import { subscriptionGate } from './subscription-gate';
import { myAccessSchema } from './access.schema';
import { accessDuringWorkShift } from './work-shift-access';

const platforms = ['CONSOLE', 'EXTENSION', 'ANDROID', 'IOS'] as const;
const states = ['USABLE', 'SUBSCRIPTION_REQUIRED', 'SUBSCRIPTION_EXPIRED'] as const;
const roles = [
  'OWNER',
  'manager',
  'receptionist',
  'housekeeper',
  'accountant',
  'storekeeper',
  'ADMIN',
  'AGENCY',
  'GUEST',
];
describe('authoritative subscription gate', () => {
  for (const platform of platforms)
    for (const role of roles)
      for (const state of states) {
        it(`${role} / ${platform} / ${state}`, () => {
          const type = ['OWNER', 'ADMIN', 'AGENCY', 'GUEST'].includes(role) ? role : 'STAFF';
          const gate = subscriptionGate(type, { subscriptionState: state }, platform);
          if (state === 'USABLE' || !['OWNER', 'STAFF'].includes(type)) expect(gate).toBeNull();
          else {
            expect(gate?.state).toBe(state);
            expect(gate?.canChoosePlan).toBe(type === 'OWNER' && platform !== 'IOS');
            expect(gate?.hint !== undefined).toBe(type === 'OWNER' && platform === 'IOS');
            expect(gate?.title).toBe(
              state === 'SUBSCRIPTION_EXPIRED' ? 'Gói sử dụng đã hết hạn' : 'Cơ sở chưa có gói sử dụng',
            );
            expect(gate?.body).toBe(
              type === 'OWNER'
                ? 'Các tính năng vận hành đang tạm khóa. Dữ liệu của bạn vẫn được giữ nguyên.'
                : 'Vui lòng liên hệ quản lý khách sạn để được hỗ trợ.',
            );
          }
        });
      }
  it('never guesses from missing metadata, empty rights, a role, hotel code, trial or PMS mode', () => {
    const base = {
      type: 'STAFF',
      id: 'staff',
      accommodationId: 'hotel',
      revision: 1,
      roleCodes: ['manager'],
      permissionCodes: [],
      delegatablePermissionCodes: [],
    };
    expect(subscriptionGate('STAFF', undefined, 'ANDROID')).toBeNull();
    expect(subscriptionGate('STAFF', myAccessSchema.parse(base), 'ANDROID')).toBeNull();
    for (const metadata of [{ code: 'STAYFLOWDEMO' }, { pmsProfileId: 'external' }, { planCode: 'TRIAL' }]) {
      const locked = myAccessSchema.parse({ ...base, ...metadata, subscriptionState: 'SUBSCRIPTION_REQUIRED' });
      expect(subscriptionGate('STAFF', locked, 'ANDROID')?.state).toBe('SUBSCRIPTION_REQUIRED');
      expect(subscriptionGate('OWNER', locked, 'CONSOLE')?.state).toBe('SUBSCRIPTION_REQUIRED');
      const usable = myAccessSchema.parse({ ...base, ...metadata, subscriptionState: 'USABLE' });
      expect(subscriptionGate('STAFF', usable, 'ANDROID')).toBeNull();
    }
  });
  it('preserves the plan state when shift filtering hides operational grants', () => {
    const access = myAccessSchema.parse({
      type: 'STAFF',
      id: 'staff',
      accommodationId: 'hotel',
      revision: 1,
      roleCodes: ['receptionist'],
      permissionCodes: ['operate'],
      delegatablePermissionCodes: [],
      requiresWorkShiftCodes: ['operate'],
      subscriptionState: 'SUBSCRIPTION_EXPIRED',
    });
    expect(subscriptionGate('STAFF', accessDuringWorkShift(access, false), 'ANDROID')?.state).toBe(
      'SUBSCRIPTION_EXPIRED',
    );
  });
  it('rejects an unknown server state instead of treating it as usable', () => {
    expect(myAccessSchema.shape.subscriptionState.safeParse('ACTIVE').success).toBe(false);
  });
});
