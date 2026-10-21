import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import {
  arrivalRatePlan,
  arrivalTerms,
  receiveReservationMutationOptions,
  receiveReservationInputSchema,
  receiveReservationTargets,
} from './index';
const typedGuest = {
  fullName: 'Guest',
  dateOfBirth: '1990-04-02',
  address: '12 Lý Thường Kiệt',
  ageGroup: 'ADULT' as const,
};
const input = {
  idempotencyKey: 'same-intent',
  roomId: 'r1',
  checkOut: '2026-10-22T05:00:00Z',
  people: [typedGuest],
};
const receipt = {
  reservation: { id: 'stay', code: 'AB12CD34', roomId: 'r1', expiresAt: input.checkOut },
  folioId: 'folio',
  idempotent: false,
  guestCredential: {
    accessToken: 'test-only-token',
    expiresAt: input.checkOut,
    guestUrl: 'https://guest.test/#private',
    reservationId: 'stay',
  },
};
describe('native reception', () => {
  it('uses a caller-owned intent key and never puts credentials into read caches', async () => {
    const keys: (string | null)[] = [];
    const bodies: unknown[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (_url, init) => {
        keys.push(new Headers(init?.headers).get('Idempotency-Key'));
        bodies.push(JSON.parse(String(init?.body)));
        return Response.json(receipt);
      },
    });
    const queryClient = new QueryClient();
    const options = receiveReservationMutationOptions({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'hotel',
    });
    const observer = new MutationObserver(queryClient, options);
    expect(options.retry).toBe(false);
    expect(options.gcTime).toBe(0);
    expect(await observer.mutate(input)).toEqual(receipt);
    await observer.mutate(input);
    expect(keys).toEqual(['same-intent', 'same-intent']);
    expect(bodies[0]).not.toHaveProperty('idempotencyKey');
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
    observer.reset();
    queryClient.clear();
  });
  it('never automatically retries an uncertain failed business POST', async () => {
    let calls = 0;
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => {
        calls++;
        return Response.json({}, { status: 503 });
      },
    });
    const queryClient = new QueryClient();
    const observer = new MutationObserver(
      queryClient,
      receiveReservationMutationOptions({ client, queryClient, sessionScope: 's', accommodationId: 'hotel' }),
    );
    await expect(observer.mutate(input)).rejects.toThrow();
    expect(calls).toBe(1);
    queryClient.clear();
  });
  it('requires the declared group and rejects fake booking ids or mixed identity records', () => {
    expect(receiveReservationInputSchema.safeParse({ ...input, people: [{ identityId: 'person' }] }).success).toBe(
      false,
    );
    expect(receiveReservationInputSchema.safeParse({ ...input, bookingId: 'fake' }).success).toBe(false);
    expect(
      receiveReservationInputSchema.safeParse({
        ...input,
        people: [{ identityId: 'person', fullName: 'Other' }],
        checkinGroupCode: 'ABC123',
      }).success,
    ).toBe(false);
  });
  it('requires the birth date and address of a guest typed at the desk, as the backend does', () => {
    const withoutBirth = { fullName: 'Guest', address: typedGuest.address, ageGroup: 'ADULT' as const };
    const withoutAddress = { fullName: 'Guest', dateOfBirth: typedGuest.dateOfBirth, ageGroup: 'ADULT' as const };
    expect(receiveReservationInputSchema.safeParse(input).success).toBe(true);
    expect(receiveReservationInputSchema.safeParse({ ...input, people: [withoutBirth] }).success).toBe(false);
    expect(receiveReservationInputSchema.safeParse({ ...input, people: [withoutAddress] }).success).toBe(false);
    expect(
      receiveReservationInputSchema.safeParse({ ...input, people: [{ ...typedGuest, address: 'ab' }] }).success,
    ).toBe(false);
  });
  it('posts a walk-in typed by the desk without a group code, with the plan only where the hotel is priced', async () => {
    const bodies: unknown[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return Response.json(receipt, { status: 201 });
      },
    });
    const queryClient = new QueryClient();
    const observer = new MutationObserver(
      queryClient,
      receiveReservationMutationOptions({ client, queryClient, sessionScope: 's', accommodationId: 'hotel' }),
    );
    const context = { nativePms: true, timeZone: 'Asia/Ho_Chi_Minh' };
    const native = arrivalTerms({ ...context, arrivalRatePlans: ['HOUR', 'DAY', 'OVERNIGHT'] });
    const external = arrivalTerms({ ...context, nativePms: false, arrivalRatePlans: [] });
    await observer.mutate({ ...input, ...arrivalRatePlan(native, 'OVERNIGHT') });
    await observer.mutate({ ...input, ...arrivalRatePlan(external, 'OVERNIGHT') });
    expect(bodies).toEqual([
      { roomId: 'r1', checkOut: input.checkOut, ratePlan: 'OVERNIGHT', people: [typedGuest] },
      { roomId: 'r1', checkOut: input.checkOut, people: [typedGuest] },
    ]);
    queryClient.clear();
  });
  it('offers only server-available READY room targets', () => {
    expect(
      receiveReservationTargets([
        { id: 'ready', available: true, statusCode: 'READY' },
        { id: 'dirty', available: true, statusCode: 'DIRTY' },
        { id: 'busy', available: false, statusCode: 'READY' },
      ]),
    ).toEqual([{ id: 'ready', available: true, statusCode: 'READY' }]);
  });
  it('also offers a PMS-occupied room where an external PMS checked the guest in', () => {
    expect(
      receiveReservationTargets(
        [
          { id: 'ready', available: true, statusCode: 'READY' },
          { id: 'occupied', available: true, statusCode: 'OCCUPIED' },
          { id: 'held', available: false, statusCode: 'OCCUPIED' },
          { id: 'dirty', available: true, statusCode: 'DIRTY' },
        ],
        ['READY', 'OCCUPIED'],
      ).map((room) => room.id),
    ).toEqual(['ready', 'occupied']);
  });
});
