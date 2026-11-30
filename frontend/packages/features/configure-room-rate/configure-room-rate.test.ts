import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { roomRateKeys, roomTypeRatesQueryOptions } from '@repo/entities/pricing';
import {
  configureRoomRateMutationOptions,
  roomRateInputSchema,
  roomRateFieldCopy,
  roomRateFieldOrder,
  saveRoomRate,
} from './index';

const input = { priceDay: 800_000, priceFirstHour: 150_000, priceExtraHour: 50_000, priceOvernight: 450_000 };
const response = {
  roomTypeId: 'type/1',
  roomTypeCode: 'DLX',
  roomTypeName: 'Deluxe',
  roomTypeActive: true,
  rate: { ...input, updatedAt: '2026-09-25T02:00:00Z' },
};

describe('configure room rate', () => {
  it('reads every room type with a null rate until one is set', async () => {
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => Response.json({ items: [response, { ...response, roomTypeId: 'type/2', rate: null }] }),
    });
    const cache = new QueryClient();
    const rates = await cache.fetchQuery(
      roomTypeRatesQueryOptions({ client, sessionScope: 's', accommodationId: 'hotel/1' }),
    );
    expect(rates.map((rate) => rate.rate?.priceDay ?? null)).toEqual([800_000, null]);
    cache.clear();
  });

  it('PUTs the four prices to the encoded room type and refreshes the rate list', async () => {
    const seen: { url: string; method?: string; body: unknown }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        seen.push({ url: String(url), method: init?.method, body: JSON.parse(String(init?.body)) });
        return Response.json(response);
      },
    });
    const queryClient = new QueryClient();
    const listKey = roomRateKeys.list('s', 'hotel/1');
    queryClient.setQueryData(listKey, []);
    const options = configureRoomRateMutationOptions({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'hotel/1',
    });
    await options.mutationFn!({ roomTypeId: 'type/1', input }, undefined as never);
    await options.onSuccess!(response, { roomTypeId: 'type/1', input }, undefined, undefined as never);
    expect(seen).toEqual([
      {
        url: 'https://api.test/api/pricing/accommodations/hotel%2F1/room-type-rates/type%2F1',
        method: 'PUT',
        body: input,
      },
    ]);
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    queryClient.clear();
  });

  it('PUTs and refreshes the rate list as one awaited step, and refreshes nothing when the PUT fails', async () => {
    let refuse = false;
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () =>
        refuse ? Response.json({ code: 'PRICING_FORBIDDEN' }, { status: 403 }) : Response.json(response),
    });
    const queryClient = new QueryClient();
    const listKey = roomRateKeys.list('s', 'hotel/1');
    queryClient.setQueryData(listKey, []);
    const save = saveRoomRate({ client, queryClient, sessionScope: 's', accommodationId: 'hotel/1' });
    refuse = true;
    await expect(save({ roomTypeId: 'type/1', input })).rejects.toMatchObject({ error: { status: 403 } });
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(false);
    refuse = false;
    await expect(save({ roomTypeId: 'type/1', input })).resolves.toMatchObject({ roomTypeId: 'type/1' });
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    queryClient.clear();
  });

  it('words every price once, in the order the form asks for them', () => {
    expect(roomRateFieldOrder.map((field) => roomRateFieldCopy[field].label)).toEqual([
      'Giá theo ngày',
      'Giá qua đêm',
      'Giá giờ đầu',
      'Giá mỗi giờ tiếp theo',
    ]);
  });

  it('rejects fractions, negatives and amounts over the backend bound before sending', () => {
    expect(roomRateInputSchema.safeParse({ ...input, priceDay: 1.5 }).success).toBe(false);
    expect(roomRateInputSchema.safeParse({ ...input, priceOvernight: -1 }).success).toBe(false);
    expect(roomRateInputSchema.safeParse({ ...input, priceExtraHour: 100_000_000_001 }).success).toBe(false);
  });
});
