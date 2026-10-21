import { expect, it } from 'vitest';
import { startingCustomPlanChoice } from './plan-choice';
import { ownerSubscriptionSchema, subscriptionPlanSchema } from './subscription.schema';
import { capacityItems, initialCapacityQuantities, subscriptionOptionLines } from './subscription-capacity';
const item = (code: string, kind: 'BASE' | 'CAPACITY', propertyLimit: number, roomLimit: number, staffLimit: number) =>
  subscriptionPlanSchema.parse({
    code,
    kind,
    versionId: code,
    name: code,
    propertyLimit,
    roomLimit,
    staffLimit,
    prices: [],
  });
const catalog = [
  item('BASE', 'BASE', 1, 20, 5),
  item('CAPACITY_PROPERTY', 'CAPACITY', 1, 0, 0),
  item('CAPACITY_ROOMS', 'CAPACITY', 0, 10, 0),
  item('CAPACITY_STAFF', 'CAPACITY', 0, 0, 5),
];
it('sizes blocks from aggregate server usage with ceiling division', () => {
  expect(initialCapacityQuantities(catalog, [{ rooms: 30, staff: 5 }])).toEqual({ CAPACITY_ROOMS: 1 });
  expect(
    initialCapacityQuantities(catalog, [
      { rooms: 30, staff: 8 },
      { rooms: 11, staff: 5 },
    ]),
  ).toEqual({ CAPACITY_PROPERTY: 1, CAPACITY_ROOMS: 3, CAPACITY_STAFF: 2 });
  expect(initialCapacityQuantities(catalog, [{ rooms: 20, staff: 5 }])).toEqual({});
});
it('uses Admin-edited block sizes and preserves legacy quantity one or absent zero', () => {
  expect(
    initialCapacityQuantities(
      catalog.map((p) => (p.code === capacityItems[1].code ? { ...p, roomLimit: 5 } : p)),
      [{ rooms: 31, staff: 0 }],
    ),
  ).toEqual({ CAPACITY_ROOMS: 3 });
  expect(subscriptionOptionLines({ optionCodes: [] }, catalog)).toEqual([]);
  expect(
    subscriptionOptionLines({ optionCodes: ['CAPACITY_ROOMS'], optionQuantities: { CAPACITY_ROOMS: 3 } }, catalog)[0]
      ?.quantity,
  ).toBe(3);
  expect(subscriptionOptionLines({ optionCodes: ['CAPACITY_ROOMS'] }, catalog)[0]?.quantity).toBe(1);
});

it('opening a current custom plan preserves purchased clusters and capacity while covering new usage', () => {
  const current = ownerSubscriptionSchema.parse({
    id: 'sub',
    ownerId: 'owner',
    planCode: 'BASE',
    revision: 'r1',
    accommodationIds: ['hotel'],
    contractPropertyLimit: null,
    contractRoomLimit: null,
    contractStaffLimit: null,
    updatedAt: '2026-10-31T00:00:00Z',
    startsAt: '2026-10-31T00:00:00Z',
    expiresAt: '2026-11-30T00:00:00Z',
    optionCodes: ['GUEST_OPERATIONS', 'CAPACITY_ROOMS'],
    optionQuantities: { CAPACITY_ROOMS: 3 },
    configured: true,
  });
  expect(startingCustomPlanChoice(catalog, current, [{ rooms: 30, staff: 5 }])).toMatchObject({
    planCode: 'BASE',
    optionCodes: ['GUEST_OPERATIONS', 'CAPACITY_ROOMS'],
    optionQuantities: { CAPACITY_ROOMS: 3 },
  });
  expect(startingCustomPlanChoice(catalog, current, [{ rooms: 61, staff: 5 }]).optionQuantities).toEqual({
    CAPACITY_ROOMS: 5,
  });
});
