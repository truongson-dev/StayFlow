import { expect, it } from 'vitest';
import { subscriptionPlanSchema, type SubscriptionPlan } from './subscription.schema';
import { selectablePlans, startingPlanChoice } from './plan-choice';

const plan = (code: string, extra: Partial<SubscriptionPlan> = {}) =>
  subscriptionPlanSchema.parse({
    versionId: `${code}-v1`,
    code,
    name: code,
    propertyLimit: 1,
    roomLimit: 20,
    staffLimit: 5,
    prices: [{ months: 1, amount: 100000, currency: 'VND' }],
    ...extra,
  });
const catalog = [
  plan('BASE', { kind: 'BASE' }),
  plan('SERVICES_STOCK', { kind: 'FEATURE', propertyLimit: 0, roomLimit: 0, staffLimit: 0 }),
  plan('PRO', { kind: 'COMBO', componentCodes: ['SERVICES_STOCK'] }),
  plan('RETIRED', { kind: 'COMBO', available: false }),
  plan('TRIAL', { kind: 'COMBO', available: false, propertyLimit: null, roomLimit: null, staffLimit: null }),
  plan('ENTERPRISE', { kind: 'COMBO', propertyLimit: null, roomLimit: null, staffLimit: null }),
];
const subscription = (planCode: string, optionCodes: string[] = []) => ({ planCode, optionCodes });

it('offers the custom foundation and the fixed-price combos on sale, never a trial, contract or retired plan', () => {
  expect(selectablePlans(catalog).map((p) => p.code)).toEqual(['BASE', 'PRO']);
});

it('starts a new subscription on the custom foundation', () => {
  expect(startingPlanChoice(catalog, undefined)).toEqual({ planCode: 'BASE', optionCodes: [] });
});

it('keeps the plan and clusters of a current plan that is on sale', () => {
  expect(startingPlanChoice(catalog, subscription('PRO', ['GUEST_OPERATIONS']))).toEqual({
    planCode: 'PRO',
    optionCodes: ['GUEST_OPERATIONS', 'SERVICES_STOCK'],
  });
});

it.each(['TRIAL', 'ENTERPRISE', 'RETIRED', 'GONE'])(
  'preselects nothing when the current plan %s is not on sale',
  (code) => {
    expect(startingPlanChoice(catalog, subscription(code, ['SERVICES_STOCK']))).toEqual({
      planCode: null,
      optionCodes: [],
    });
  },
);
