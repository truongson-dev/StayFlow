import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { apiErrorCode, createHttpClient } from '@repo/shared/api';
import { voucherCollectionQueryOptions, voucherKeys, voucherSchema } from '@repo/entities/pricing';
import { manageVoucherMutations, voucherCodeSchema, voucherTermsSchema, type VoucherTerms } from './index';

const voucher = {
  id: 'voucher/1',
  code: 'SUMMER10',
  type: 'PERCENT',
  value: 10,
  maxDiscount: 200_000,
  minSpend: 0,
  validFrom: '2026-09-24T17:00:00Z',
  validTo: null,
  quota: 0,
  usedCount: 3,
  isActive: true,
  version: 4,
  createdAt: '2026-09-20T02:00:00Z',
  updatedAt: '2026-09-21T02:00:00Z',
} as const;
const terms: VoucherTerms = {
  type: 'FIXED',
  value: 100_000,
  maxDiscount: 0,
  minSpend: 500_000,
  validFrom: null,
  validTo: '2026-12-31T16:59:59.999Z',
  quota: 50,
  isActive: true,
};

function setup(respond: (method?: string) => Response = () => Response.json(voucher)) {
  const seen: { url: string; method?: string; body?: unknown }[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url, init) => {
      seen.push({
        url: String(url),
        method: init?.method,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return respond(init?.method);
    },
  });
  const queryClient = new QueryClient();
  const key = voucherKeys.collection('s', 'hotel/1');
  queryClient.setQueryData(key, []);
  const mutations = manageVoucherMutations({ client, queryClient, sessionScope: 's', accommodationId: 'hotel/1' });
  return { seen, queryClient, key, mutations };
}

describe('manage voucher', () => {
  it('parses a backend voucher and collects every page', async () => {
    expect(voucherSchema.parse(voucher).validTo).toBeNull();
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => Response.json({ items: [voucher], page: 0, size: 100, hasNext: false }),
    });
    const cache = new QueryClient();
    const vouchers = await cache.fetchQuery(
      voucherCollectionQueryOptions({ client, sessionScope: 's', accommodationId: 'hotel/1' }),
    );
    expect(vouchers.map((v) => v.code)).toEqual(['SUMMER10']);
    cache.clear();
  });

  it('creates with an upper-cased code, or none so the backend generates one', async () => {
    const { seen, mutations } = setup();
    await mutations.create.mutationFn!({ code: ' summer10 ', terms }, undefined as never);
    await mutations.create.mutationFn!({ code: '  ', terms }, undefined as never);
    expect(seen.map((r) => [r.method, r.url])).toEqual([
      ['POST', 'https://api.test/api/pricing/accommodations/hotel%2F1/vouchers'],
      ['POST', 'https://api.test/api/pricing/accommodations/hotel%2F1/vouchers'],
    ]);
    expect(seen[0]?.body).toEqual({ code: 'SUMMER10', ...terms });
    expect(seen[1]?.body).toEqual(terms);
  });

  it('edits with the read version and never sends the code; switching off keeps the other terms', async () => {
    const { seen, queryClient, key, mutations } = setup();
    await mutations.update.mutationFn!({ voucher: { id: 'voucher/1', version: 4 }, terms }, undefined as never);
    await mutations.setActive.mutationFn!({ voucher: voucherSchema.parse(voucher), active: false }, undefined as never);
    expect(seen[0]).toEqual({
      url: 'https://api.test/api/pricing/accommodations/hotel%2F1/vouchers/voucher%2F1',
      method: 'PATCH',
      body: { version: 4, ...terms },
    });
    expect(seen[1]?.body).toEqual({
      version: 4,
      type: 'PERCENT',
      value: 10,
      maxDiscount: 200_000,
      minSpend: 0,
      validFrom: '2026-09-24T17:00:00Z',
      validTo: null,
      quota: 0,
      isActive: false,
    });
    await mutations.setActive.onSettled!(
      undefined,
      null,
      { voucher: voucherSchema.parse(voucher), active: false },
      undefined,
      undefined as never,
    );
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    queryClient.clear();
  });

  it('surfaces a stale version as the backend conflict', async () => {
    const { mutations } = setup(() =>
      Response.json({ code: 'PRICING_STALE_VERSION', message: 'stale' }, { status: 409 }),
    );
    await expect(
      mutations.update.mutationFn!({ voucher: { id: 'voucher/1', version: 3 }, terms }, undefined as never),
    ).rejects.toSatisfy((error: unknown) => apiErrorCode(error) === 'PRICING_STALE_VERSION');
  });

  it('refuses a percent over 100, a zero value, a reversed validity and a malformed code', () => {
    expect(voucherTermsSchema.safeParse({ ...terms, type: 'PERCENT', value: 101 }).success).toBe(false);
    expect(voucherTermsSchema.safeParse({ ...terms, value: 0 }).success).toBe(false);
    expect(
      voucherTermsSchema.safeParse({ ...terms, validFrom: '2027-01-01T00:00:00Z', validTo: '2026-12-31T00:00:00Z' })
        .success,
    ).toBe(false);
    expect(voucherCodeSchema.safeParse('A').success).toBe(false);
    expect(voucherCodeSchema.safeParse('tết').success).toBe(false);
    expect(voucherCodeSchema.parse('tet-2027')).toBe('TET-2027');
  });
});
