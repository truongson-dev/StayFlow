import { describe, expect, it } from 'vitest';
import { ownerSubscriptionSchema, subscriptionPlanSchema } from './subscription.schema';
import {
  subscriptionCapacityRows,
  subscriptionComposition,
  subscriptionDaysLeft,
  subscriptionPlanLabel,
} from './subscription-plan-view';

const plan = (code: string, kind: 'BASE' | 'FEATURE' | 'CAPACITY' | 'COMBO', extra: object = {}) =>
  subscriptionPlanSchema.parse({
    versionId: code,
    code,
    name: `Tên ${code}`,
    kind,
    propertyLimit: null,
    roomLimit: null,
    staffLimit: null,
    prices: [],
    ...extra,
  });
const catalog = [
  plan('BASE', 'BASE', { name: 'Nền lưu trú', propertyLimit: 1, roomLimit: 20, staffLimit: 5 }),
  plan('FEATURE_GUEST', 'FEATURE', { name: 'Vận hành khách' }),
  plan('FEATURE_STOCK', 'FEATURE', { name: 'Dịch vụ & kho' }),
  plan('CAPACITY_ROOMS', 'CAPACITY', { name: 'Thêm phòng', roomLimit: 10 }),
  plan('PRO', 'COMBO', {
    name: 'Pro',
    componentCodes: ['FEATURE_GUEST'],
    propertyLimit: 2,
    roomLimit: 50,
    staffLimit: 15,
  }),
  plan('TRIAL', 'COMBO', { name: 'Dùng thử', componentCodes: ['FEATURE_GUEST', 'FEATURE_STOCK'], available: false }),
];
const subscription = (extra: object = {}) =>
  ownerSubscriptionSchema.parse({
    id: 's',
    ownerId: 'o',
    planCode: 'PRO',
    revision: 'r',
    accommodationIds: ['h1'],
    contractPropertyLimit: null,
    contractRoomLimit: null,
    contractStaffLimit: null,
    updatedAt: '2026-10-01T00:00:00Z',
    startsAt: '2026-10-01T00:00:00Z',
    expiresAt: '2026-11-01T00:00:00Z',
    ...extra,
  });

describe('subscriptionPlanLabel', () => {
  it('names a custom purchase, a catalog plan, a trial and a plan the catalog dropped', () => {
    expect(subscriptionPlanLabel('BASE', catalog)).toEqual({ key: 'Tùy chỉnh' });
    expect(subscriptionPlanLabel('PRO', catalog)).toEqual({ key: '{0}', values: ['Pro'] });
    expect(subscriptionPlanLabel('TRIAL', catalog)).toEqual({ key: '{0}', values: ['Dùng thử'] });
    expect(subscriptionPlanLabel('LEGACY', catalog)).toEqual({ key: 'Gói không còn trong danh mục' });
  });
});

describe('subscriptionComposition', () => {
  const names = (value: ReturnType<typeof subscription>) => subscriptionComposition(value, catalog).map((p) => p.name);
  it('lists the foundation and the clusters of a combo', () => {
    expect(names(subscription())).toEqual(['Nền lưu trú', 'Vận hành khách']);
  });
  it('follows the trial entry and a custom purchase with its bought clusters, skipping capacity blocks', () => {
    expect(names(subscription({ planCode: 'TRIAL' }))).toEqual(['Nền lưu trú', 'Vận hành khách', 'Dịch vụ & kho']);
    expect(names(subscription({ planCode: 'BASE', optionCodes: ['FEATURE_STOCK', 'CAPACITY_ROOMS'] }))).toEqual([
      'Nền lưu trú',
      'Dịch vụ & kho',
    ]);
  });
  it('does not repeat a cluster bought on top of a combo and ignores codes the catalog lacks', () => {
    expect(names(subscription({ optionCodes: ['FEATURE_GUEST', 'FEATURE_STOCK', 'GONE'] }))).toEqual([
      'Nền lưu trú',
      'Vận hành khách',
      'Dịch vụ & kho',
    ]);
  });
});

describe('subscriptionCapacityRows', () => {
  const pro = catalog.find((p) => p.code === 'PRO');
  const rows = (value: ReturnType<typeof subscription>, usage: { rooms: number; staff: number }[]) =>
    subscriptionCapacityRows(value, pro, usage);
  it('measures usage against the plan limit with what is left', () => {
    expect(rows(subscription(), [{ rooms: 10, staff: 3 }])).toEqual([
      { code: 'CAPACITY_PROPERTY', label: 'Cơ sở', used: 1, limit: 2, remaining: 1, ratio: 0.5, full: false },
      { code: 'CAPACITY_ROOMS', label: 'Phòng', used: 10, limit: 50, remaining: 40, ratio: 0.2, full: false },
      { code: 'CAPACITY_STAFF', label: 'Nhân viên', used: 3, limit: 15, remaining: 12, ratio: 0.2, full: false },
    ]);
  });
  it('prefers the effective limit and falls back to the contract limit when the plan has none', () => {
    expect(rows(subscription({ effectiveRoomLimit: 70 }), [{ rooms: 10, staff: 0 }])[1]!.limit).toBe(70);
    const contract = subscription({ planCode: 'GONE', contractRoomLimit: 12 });
    expect(subscriptionCapacityRows(contract, undefined, [{ rooms: 4, staff: 0 }])[1]).toMatchObject({
      limit: 12,
      remaining: 8,
    });
  });
  it('shows no bar or remainder without a limit', () => {
    const unlimited = subscriptionCapacityRows(subscription({ planCode: 'GONE' }), undefined, [{ rooms: 4, staff: 1 }]);
    expect(unlimited[1]).toMatchObject({ used: 4, limit: null, remaining: null, ratio: null, full: false });
  });
  it('is full at the limit and never reports a negative remainder over it', () => {
    expect(rows(subscription(), [{ rooms: 50, staff: 0 }])[1]).toMatchObject({ remaining: 0, ratio: 1, full: true });
    expect(rows(subscription(), [{ rooms: 61, staff: 0 }])[1]).toMatchObject({ remaining: 0, ratio: 1, full: true });
  });
});

describe('subscriptionDaysLeft', () => {
  const now = Date.parse('2026-10-31T12:00:00Z');
  it('rounds a started day up and stops at zero once the term ended', () => {
    expect(subscriptionDaysLeft('2026-11-01T00:00:00Z', now)).toBe(1);
    expect(subscriptionDaysLeft('2026-11-10T12:00:00Z', now)).toBe(10);
    expect(subscriptionDaysLeft('2026-10-30T00:00:00Z', now)).toBe(0);
    expect(subscriptionDaysLeft('not a date', now)).toBe(0);
  });
});
