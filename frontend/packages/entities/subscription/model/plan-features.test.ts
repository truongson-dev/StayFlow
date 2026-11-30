import { expect, it } from 'vitest';
import { subscriptionPlanSchema, type SubscriptionPlan } from './subscription.schema';
import { planFeatureCodes } from './plan-features';

const plan = (code: string, extra: Partial<SubscriptionPlan> = {}) =>
  subscriptionPlanSchema.parse({
    versionId: `${code}-v1`,
    code,
    name: code,
    propertyLimit: 1,
    roomLimit: 20,
    staffLimit: 5,
    prices: [],
    ...extra,
  });
const catalog = [
  plan('BASE', { kind: 'BASE', permissionCodes: ['booking.stay.read'] }),
  plan('GUEST_OPERATIONS', {
    kind: 'FEATURE',
    propertyLimit: 0,
    roomLimit: 0,
    staffLimit: 0,
    permissionCodes: ['task.task.create'],
  }),
  plan('AI_ASSISTANT', {
    kind: 'FEATURE',
    propertyLimit: 0,
    roomLimit: 0,
    staffLimit: 0,
    permissionCodes: ['chatbot.chat.use'],
  }),
  plan('STARTER'),
  plan('PRO', { componentCodes: ['GUEST_OPERATIONS'] }),
  plan('BUSINESS', { componentCodes: ['GUEST_OPERATIONS', 'AI_ASSISTANT'] }),
];
const codes = (code: string) =>
  planFeatureCodes(
    catalog.find((p) => p.code === code)!,
    catalog,
  ).sort();

it('gives a combo the foundation plus the clusters it composes, never its own empty list', () => {
  expect(codes('STARTER')).toEqual(['booking.stay.read']);
  expect(codes('PRO')).toEqual(['booking.stay.read', 'task.task.create']);
  expect(codes('BUSINESS')).toEqual(['booking.stay.read', 'chatbot.chat.use', 'task.task.create']);
});

it('gives a foundation or a cluster exactly its own codes', () => {
  expect(codes('BASE')).toEqual(['booking.stay.read']);
  expect(codes('GUEST_OPERATIONS')).toEqual(['task.task.create']);
});
