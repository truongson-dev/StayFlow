import { expect, it } from 'vitest';
import { subscriptionPlanSchema, paymentQrSchema } from './subscription.schema';
it('preserves shared Business capacity and unresolved Enterprise contract limits', () => {
  const plan = {
    versionId: 'business-v1',
    code: 'BUSINESS',
    name: 'Business',
    propertyLimit: 2,
    roomLimit: 100,
    staffLimit: 50,
    prices: [{ months: 1, amount: 590000, currency: 'VND' }],
  };
  expect(subscriptionPlanSchema.parse(plan).propertyLimit).toBe(2);
  expect(
    subscriptionPlanSchema.parse({
      ...plan,
      code: 'ENTERPRISE',
      propertyLimit: null,
      roomLimit: null,
      staffLimit: null,
      prices: [],
    }).propertyLimit,
  ).toBeNull();
});
it('rejects QR response images that could fetch from another origin or contain active SVG', () => {
  const qr = {
    scope: 'company',
    agencyId: null,
    label: 'StayFlow',
    revision: '11111111-1111-4111-8111-111111111111',
    updatedAt: '2026-10-26T00:00:00Z',
  };
  expect(paymentQrSchema.safeParse({ ...qr, imageDataUrl: 'https://other.example/qr.svg' }).success).toBe(false);
  expect(paymentQrSchema.safeParse({ ...qr, imageDataUrl: 'data:image/svg+xml;base64,aGVsbG8=' }).success).toBe(false);
});
