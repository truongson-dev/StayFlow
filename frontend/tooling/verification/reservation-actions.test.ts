import { registerReservationMutationOptions } from '../../packages/features/register-reservation/index';
import { describe, expect, it } from 'vitest';
import { createHttpClient, createQueryClient } from '../../packages/shared/api/index';
import { reservationKeys } from '../../packages/entities/reservation/index';
import { staffKeys } from '../../packages/entities/staff/index';
import { generateReservationQrMutationOptions } from '../../packages/features/generate-reservation-qr/index';
import { updateReservationExpiryMutationOptions } from '../../packages/features/update-reservation-expiry/index';

const expiry = { expiresAt: '2026-09-09T00:00:00Z' };
const reservation = { id: 'stay', code: 'AB12CD34', roomId: 'room', ...expiry };

describe('manage reservation behavior', () => {
  it('preserves the created display code while caching the stay under its internal ID only', async () => {
    const credential = { accessToken: 'secret', ...expiry, guestUrl: 'https://guest.test', reservationId: 'stay' };
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (input, init) => {
        expect(String(input)).toBe('https://example.test/api/booking/accommodations/hotel/reservations');
        expect(init?.method).toBe('POST');
        return Response.json({ reservation, guestCredential: credential });
      },
    });
    const queryClient = createQueryClient();
    const observer = queryClient
      .getMutationCache()
      .build(
        queryClient,
        registerReservationMutationOptions({ client, queryClient, sessionScope: 's', accommodationId: 'hotel' }),
      );
    const result = await observer.execute({ roomId: 'room', ...expiry });
    expect(result.reservation.code).toBe('AB12CD34');
    expect(result.reservation.id).toBe('stay');
    expect(queryClient.getQueryData(reservationKeys.detail('s', 'hotel', 'stay'))).toEqual(reservation);
    expect(queryClient.getQueryData(reservationKeys.detail('s', 'hotel', 'AB12CD34'))).toBeUndefined();
    expect(
      JSON.stringify(
        queryClient
          .getQueryCache()
          .getAll()
          .map((query) => query.state.data),
      ),
    ).not.toContain('secret');
    queryClient.clear();
  });
  it('validates expiry before transport and preserves server authority for conflict', async () => {
    let calls = 0;
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async () => {
        calls++;
        return Response.json(
          { code: 'RESERVATION_CONFLICT', message: 'An expired reservation cannot be reopened' },
          { status: 409 },
        );
      },
    });
    const queryClient = createQueryClient();
    const observer = queryClient.getMutationCache().build(
      queryClient,
      updateReservationExpiryMutationOptions({
        client,
        queryClient,
        sessionScope: 's',
        accommodationId: 'hotel',
        reservationId: 'stay',
      }),
    );
    await expect(observer.execute({ expiresAt: 'tomorrow' })).rejects.toThrow();
    expect(calls).toBe(0);
    await expect(observer.execute(expiry)).rejects.toMatchObject({
      error: { status: 409, code: 'RESERVATION_CONFLICT' },
    });
    expect(calls).toBe(1);
    queryClient.clear();
  });

  it('updates via PATCH and invalidates only scoped reservation detail and activity', async () => {
    const requests: { url: string; method: string | undefined; body: unknown }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (input, init) => {
        requests.push({ url: String(input), method: init?.method, body: init?.body });
        return Response.json(reservation);
      },
    });
    const queryClient = createQueryClient();
    const detail = reservationKeys.detail('s', 'hotel', 'stay');
    const other = reservationKeys.detail('s2', 'hotel', 'stay');
    const activity = [...staffKeys.activities('s', 'hotel'), 'page'];
    queryClient.setQueryData(detail, reservation);
    queryClient.setQueryData(other, reservation);
    queryClient.setQueryData(activity, []);
    const observer = queryClient.getMutationCache().build(
      queryClient,
      updateReservationExpiryMutationOptions({
        client,
        queryClient,
        sessionScope: 's',
        accommodationId: 'hotel',
        reservationId: 'stay',
      }),
    );
    await observer.execute(expiry);
    expect(requests).toEqual([
      {
        url: 'https://example.test/api/booking/accommodations/hotel/reservations/stay/expiry',
        method: 'PATCH',
        body: JSON.stringify(expiry),
      },
    ]);
    expect(queryClient.getQueryState(detail)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(activity)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
    queryClient.clear();
  });

  it('treats generated QR as an ephemeral credential action and refreshes activity only', async () => {
    const credential = { accessToken: 'secret', ...expiry, guestUrl: 'https://guest.test', reservationId: 'stay' };
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (input, init) => {
        expect(String(input)).toBe('https://example.test/api/booking/accommodations/hotel/reservations/stay/qr');
        expect(init?.method).toBe('POST');
        expect(init?.cache).toBe('no-store');
        return Response.json(credential);
      },
    });
    const queryClient = createQueryClient();
    const detail = reservationKeys.detail('s', 'hotel', 'stay');
    const activity = staffKeys.activities('s', 'hotel');
    queryClient.setQueryData(detail, reservation);
    queryClient.setQueryData(activity, []);
    const options = generateReservationQrMutationOptions({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'hotel',
      reservationId: 'stay',
    });
    const observer = queryClient.getMutationCache().build(queryClient, options);
    expect(await observer.execute(undefined)).toEqual(credential);
    expect(queryClient.getQueryState(detail)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(activity)?.isInvalidated).toBe(true);
    expect(options.gcTime).toBe(0);
    expect(options.retry).toBe(false);
    queryClient.clear();
  });
});
