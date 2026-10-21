import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { createConfigureBusinessPolicyFeature, businessPolicyInputSchema } from './configure';

const input = { value: { reminderMinutes: 4, escalationMinutes: 9 } };
const entry = {
  key: 'task.sla',
  id: null,
  accommodationId: 'hotel',
  stored: false,
  source: 'DEFAULT',
  value: input.value,
  enabled: null,
  createdAt: null,
  updatedAt: null,
};
function setup(status = 200) {
  let scope: string | null = 's1';
  const requests: { url: string; method?: string; body: unknown }[] = [];
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async (url, init) => {
      requests.push({ url: String(url), method: init?.method, body: JSON.parse(String(init?.body)) as unknown });
      return status === 200 ? Response.json(entry) : Response.json({ code: 'REJECTED' }, { status });
    },
  });
  const feature = createConfigureBusinessPolicyFeature({
    client,
    queryClient,
    accommodationId: 'hotel',
    sessionScope: 's1',
    getSessionScope: () => scope,
  });
  return {
    feature,
    queryClient,
    requests,
    invalidate,
    changeScope: () => {
      scope = null;
    },
  };
}
describe('business-policy direct writes', () => {
  it('creates with key and refreshes the affected list and detail', async () => {
    const { feature, queryClient, requests, invalidate } = setup();
    await queryClient.getMutationCache().build(queryClient, feature.createMutationOptions).execute(input);
    expect(requests).toEqual([
      {
        url: 'https://test.invalid/api/configuration/accommodations/hotel/business-policies',
        method: 'POST',
        body: { ...input, key: 'task.sla' },
      },
    ]);
    expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([
      ['configuration', 's1', 'hotel', 'business-policies', 'list'],
      ['configuration', 's1', 'hotel', 'business-policies', 'detail', 'task.sla'],
    ]);
  });
  it('updates without proof or create-only key', async () => {
    const { feature, queryClient, requests } = setup();
    await queryClient.getMutationCache().build(queryClient, feature.updateMutationOptions).execute(input);
    expect(requests).toEqual([
      {
        url: 'https://test.invalid/api/configuration/accommodations/hotel/business-policies/task.sla',
        method: 'PUT',
        body: input,
      },
    ]);
  });
  it('resets to default with one DELETE and no OTP fields', async () => {
    const { feature, queryClient, requests } = setup();
    const result = await queryClient
      .getMutationCache()
      .build(queryClient, feature.deleteMutationOptions)
      .execute(undefined);
    expect(result.source).toBe('DEFAULT');
    expect(requests).toEqual([
      {
        url: 'https://test.invalid/api/configuration/accommodations/hotel/business-policies/task.sla',
        method: 'DELETE',
        body: {},
      },
    ]);
  });
  it('blocks a stale session before transport', async () => {
    const { feature, queryClient, requests, changeScope } = setup();
    changeScope();
    await expect(
      queryClient.getMutationCache().build(queryClient, feature.updateMutationOptions).execute(input),
    ).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });
  it.each([401, 403, 409, 422, 429])('HTTP %s never retries or invalidates', async (status) => {
    const { feature, queryClient, requests, invalidate } = setup(status);
    await expect(
      queryClient.getMutationCache().build(queryClient, feature.updateMutationOptions).execute(input),
    ).rejects.toMatchObject({ error: { status } });
    expect(requests).toHaveLength(1);
    expect(invalidate).not.toHaveBeenCalled();
  });
  it('rejects unordered SLA, overflow and unknown fields', () => {
    for (const value of [
      { reminderMinutes: 0, escalationMinutes: 10 },
      { reminderMinutes: 10, escalationMinutes: 5 },
      { reminderMinutes: 5, escalationMinutes: 2147483648 },
      { reminderMinutes: 5, escalationMinutes: 10, extra: true },
    ])
      expect(businessPolicyInputSchema.safeParse({ value }).success).toBe(false);
  });
});
it('configures any catalog policy key on its own path and refreshes only that detail', async () => {
  const requests: { url: string; method: string | undefined; body: unknown }[] = [];
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const vat = { enabled: true, percent: 10 };
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async (url, init) => {
      requests.push({ url: String(url), method: init?.method, body: JSON.parse(String(init?.body)) as unknown });
      if (String(url).endsWith('challenge')) return Response.json({ challengeId: 'proof' });
      return Response.json({ ...entry, key: 'tax.vat', stored: true, source: 'STORED', value: vat });
    },
  });
  const feature = createConfigureBusinessPolicyFeature(
    { client, queryClient, accommodationId: 'hotel', sessionScope: 's1', getSessionScope: () => 's1' },
    'tax.vat',
  );
  await expect(
    queryClient
      .getMutationCache()
      .build(queryClient, feature.createMutationOptions)
      .execute({ value: { enabled: true, percent: 101 } }),
  ).rejects.toThrow();
  const saved = await queryClient
    .getMutationCache()
    .build(queryClient, feature.createMutationOptions)
    .execute({ value: vat });
  expect(saved.value).toEqual(vat);
  expect(requests.map(({ url, method }) => [method, url])).toEqual([
    ['POST', 'https://test.invalid/api/configuration/accommodations/hotel/business-policies'],
  ]);
  expect(requests[0]?.body).toEqual({ value: vat, key: 'tax.vat' });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: ['configuration', 's1', 'hotel', 'business-policies', 'detail', 'tax.vat'],
    exact: true,
  });
});
