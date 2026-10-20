import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { ApiRequestError, createHttpClient } from '@repo/shared/api';
import { bookingKeys, checkoutChatKeys } from '@repo/entities/booking';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { folioKeys } from '@repo/entities/folio';
import { propertyKeys } from '@repo/entities/property';
import { checkOutStayMutationOptions } from './index';

const state = {
  bookingId: 'b-1',
  bookingStatus: 'CHECKED_IN',
  checkout: {
    triggerSource: 'RECEPTION',
    initiatedAt: '2026-09-27T04:00:00Z',
    inspectionRequired: false,
    inspectionTaskIds: [],
    chargesRecordedAt: '2026-09-27T04:10:00Z',
  },
  lateSurcharge: null,
  folio: { folioId: 'f-1', status: 'OPEN', total: 1100000, vat: 0, paid: 0, balance: 1100000 },
  settled: false,
};
function harness(body: unknown, status = 201) {
  const cache = new QueryClient();
  const requests: { url: string; init?: RequestInit }[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url, init) => {
      requests.push({ url: String(url), init });
      return Response.json(body, { status });
    },
  });
  const deps = { client, queryClient: cache, sessionScope: 's', accommodationId: 'acc-1' };
  return { cache, requests, deps };
}

describe('check out a stay', () => {
  it('accepts inspection and ownership in one bodyless request and refreshes ownership', async () => {
    const { cache, requests, deps } = harness(state, 200);
    const chat = checkoutChatKeys.status({
      sessionScope: 's',
      accommodationId: 'acc-1',
      bookingId: 'b-1',
      bookingRoomId: 'room',
    });
    cache.setQueryData(chat, null);
    await new MutationObserver(cache, checkOutStayMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      step: 'inspection-accepted',
      note: 'Da kiem tra',
    });
    expect(requests[0]?.url).toContain('/inspection-accepted?note=Da+kiem+tra');
    expect(requests[0]?.init?.body).toBeUndefined();
    expect(cache.getQueryState(chat)?.isInvalidated).toBe(true);
  });

  it('refreshes the actual owner after a competing receptionist receives the checkout', async () => {
    const { cache, deps } = harness({ code: 'BOOKING_CHECKOUT_CHAT_CLAIMED', message: 'claimed' }, 409);
    const chat = checkoutChatKeys.status({
      sessionScope: 's',
      accommodationId: 'acc-1',
      bookingId: 'b-1',
      bookingRoomId: 'room',
    });
    cache.setQueryData(chat, null);
    await expect(
      new MutationObserver(cache, checkOutStayMutationOptions(deps)).mutate({
        bookingId: 'b-1',
        step: 'inspection-accepted',
      }),
    ).rejects.toBeInstanceOf(ApiRequestError);
    expect(cache.getQueryState(chat)?.isInvalidated).toBe(true);
  });

  it('records charges with the late surcharge answer and stores the returned state', async () => {
    const { cache, requests, deps } = harness(state, 200);
    const folio = folioKeys.detail('s', 'acc-1', 'b-1');
    const rooms = propertyKeys.roomLists('s', 'acc-1');
    for (const key of [folio, rooms]) cache.setQueryData(key, {});
    await new MutationObserver(cache, checkOutStayMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      step: 'charges',
      lines: [{ description: 'Minibar', quantity: 2, unitAmount: 50000, vat: 'FULL_RATE' }],
      applyLateSurcharge: true,
    });
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/acc-1/bookings/b-1/checkout/charges');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      lines: [{ description: 'Minibar', quantity: 2, unitAmount: 50000, vat: 'FULL_RATE' }],
      applyLateSurcharge: true,
    });
    expect(cache.getQueryData(bookingKeys.checkout('s', 'acc-1', 'b-1'))).toMatchObject({ bookingId: 'b-1' });
    expect(cache.getQueryState(folio)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(rooms)?.isInvalidated).toBe(false);
  });

  it('confirms the early departure re-pricing and keeps its preview', async () => {
    const early = { departureDate: '2026-09-26', nights: 2, roomTotal: null, adjustedRoomTotal: null };
    const { cache, requests, deps } = harness({ ...state, earlyDeparture: early }, 200);
    await new MutationObserver(cache, checkOutStayMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      step: 'charges',
      lines: [],
      confirmEarlyDeparture: true,
    });
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({ lines: [], confirmEarlyDeparture: true });
    expect(cache.getQueryData(bookingKeys.checkout('s', 'acc-1', 'b-1'))).toMatchObject({ earlyDeparture: early });
  });

  it('posts body-less steps and refreshes rooms and the cash shift on finalize', async () => {
    const { cache, requests, deps } = harness({ ...state, bookingStatus: 'CHECKED_OUT' }, 200);
    const rooms = propertyKeys.roomLists('s', 'acc-1');
    const shift = cashShiftKeys.current('s', 'acc-1');
    for (const key of [rooms, shift]) cache.setQueryData(key, {});
    await new MutationObserver(cache, checkOutStayMutationOptions(deps)).mutate({ bookingId: 'b-1', step: 'finalize' });
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/acc-1/bookings/b-1/checkout/finalize');
    expect(requests[0]?.init?.body).toBeUndefined();
    expect(cache.getQueryState(rooms)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(shift)?.isInvalidated).toBe(true);
  });

  it('sends the rooms to inspection or skips it without a body and refreshes the desk lists', async () => {
    const { cache, requests, deps } = harness(state, 200);
    const observer = new MutationObserver(cache, checkOutStayMutationOptions(deps));
    const lists = bookingKeys.lists('s', 'acc-1');
    for (const step of ['inspection-requested', 'inspection-skipped'] as const) {
      cache.setQueryData(lists, {});
      await observer.mutate({ bookingId: 'b-1', step });
      expect(cache.getQueryState(lists)?.isInvalidated).toBe(true);
    }
    expect(requests.map((request) => request.url)).toEqual([
      'https://api.test/api/booking/accommodations/acc-1/bookings/b-1/checkout/inspection-requested',
      'https://api.test/api/booking/accommodations/acc-1/bookings/b-1/checkout/inspection-skipped',
    ]);
    expect(requests.map((request) => request.init?.body)).toEqual([undefined, undefined]);
  });

  it('no longer takes a manual inspection confirmation', async () => {
    const { cache, requests, deps } = harness(state, 200);
    await expect(
      new MutationObserver(cache, checkOutStayMutationOptions(deps)).mutate({
        bookingId: 'b-1',
        step: 'inspection-confirmed',
        note: 'Lễ tân đã kiểm tra',
      } as never),
    ).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });

  it('returns the key without a body, or with the confirmed early departure or the late surcharge answer', async () => {
    const { cache, requests, deps } = harness(state, 200);
    const observer = new MutationObserver(cache, checkOutStayMutationOptions(deps));
    await observer.mutate({ bookingId: 'b-1', step: 'key-returned' });
    await observer.mutate({ bookingId: 'b-1', step: 'key-returned', confirmEarlyDeparture: true });
    await observer.mutate({ bookingId: 'b-1', step: 'key-returned', applyLateSurcharge: false });
    expect(requests.map((request) => request.url)).toEqual(
      Array(3).fill('https://api.test/api/booking/accommodations/acc-1/bookings/b-1/checkout/key-returned'),
    );
    expect(requests[0]?.init?.body).toBeUndefined();
    expect(JSON.parse(String(requests[1]?.init?.body))).toEqual({ confirmEarlyDeparture: true });
    // CO-08: the late surcharge quoted again at the key.
    expect(JSON.parse(String(requests[2]?.init?.body))).toEqual({ applyLateSurcharge: false });
  });

  it('refreshes separate and shared reservation folios after the key can reprice the departure', async () => {
    const { cache, deps } = harness(state, 200);
    const shared = folioKeys.reservation('s', 'acc-1', 'stay-a');
    const separate = folioKeys.reservation('s', 'acc-1', 'stay-b');
    const otherHotel = folioKeys.reservation('s', 'acc-2', 'stay-c');
    for (const key of [shared, separate, otherHotel]) cache.setQueryData(key, {});
    await new MutationObserver(cache, checkOutStayMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      step: 'key-returned',
      confirmEarlyDeparture: true,
    });
    expect(cache.getQueryState(shared)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(separate)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(otherHotel)?.isInvalidated).toBe(false);
  });

  it('cancels a checkout without a body and refreshes the desk lists', async () => {
    const { cache, requests, deps } = harness({ ...state, checkout: null }, 200);
    const lists = bookingKeys.lists('s', 'acc-1');
    const tape = bookingKeys.tapeCharts('s', 'acc-1');
    const unassigned = bookingKeys.unassignedRooms('s', 'acc-1');
    const rooms = propertyKeys.roomLists('s', 'acc-1');
    for (const key of [lists, tape, unassigned, rooms]) cache.setQueryData(key, {});
    await new MutationObserver(cache, checkOutStayMutationOptions(deps)).mutate({ bookingId: 'b-1', step: 'cancel' });
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/acc-1/bookings/b-1/checkout/cancel');
    expect(requests[0]?.init?.body).toBeUndefined();
    expect(cache.getQueryData(bookingKeys.checkout('s', 'acc-1', 'b-1'))).toMatchObject({ checkout: null });
    expect(cache.getQueryState(lists)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(tape)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(unassigned)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(rooms)?.isInvalidated).toBe(false);
  });

  it("cancels one room's guest request with the room as a query parameter, still without a body", async () => {
    const { cache, requests, deps } = harness({ ...state, checkout: null }, 200);
    await new MutationObserver(cache, checkOutStayMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      step: 'cancel',
      bookingRoomId: 'br 2',
    });
    expect(requests[0]?.url).toBe(
      'https://api.test/api/booking/accommodations/acc-1/bookings/b-1/checkout/cancel?bookingRoomId=br+2',
    );
    expect(requests[0]?.init?.body).toBeUndefined();
  });

  it('surfaces the balance due with its amount', async () => {
    const { cache, deps } = harness({ code: 'BOOKING_BALANCE_DUE', message: 'due', params: { balance: 300000 } }, 409);
    const failure = await new MutationObserver(cache, checkOutStayMutationOptions(deps))
      .mutate({ bookingId: 'b-1', step: 'key-returned' })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiRequestError);
    expect((failure as ApiRequestError).error).toMatchObject({
      code: 'BOOKING_BALANCE_DUE',
      params: { balance: 300000 },
    });
  });
});
