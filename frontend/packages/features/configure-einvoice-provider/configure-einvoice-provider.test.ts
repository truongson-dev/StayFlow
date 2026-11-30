import { expect, it, vi } from 'vitest';
import { QueryClient, type MutationOptions } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { einvoiceKeys } from '@repo/entities/einvoice';
import { createConfigureEinvoiceProviderFeature, type EinvoiceProviderInput } from '.';

const provider = {
  provider: 'MISA',
  endpoint: 'https://api.meinvoice.vn',
  enabled: true,
  taxCode: '0101',
  username: 'ketoan',
  hasSecret: true,
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T00:00:00Z',
};
const input: EinvoiceProviderInput = {
  endpoint: 'https://api.meinvoice.vn',
  enabled: true,
  taxCode: '0101',
  username: 'ketoan',
  clientId: 'id',
  clientSecret: 'secret',
  password: 'pw',
};

function setup(scope = { current: 's' }) {
  const queryClient = new QueryClient();
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    const path = String(url);
    if (path.endsWith('/challenge')) return Response.json({ challengeId: 'ch' });
    if (path.endsWith('/connection-test'))
      return Response.json({ connected: true, templates: [{ serial: '1C26TYY', template: '1', name: 'HĐ GTGT' }] });
    return Response.json(provider);
  });
  const feature = createConfigureEinvoiceProviderFeature({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => scope.current,
    accommodationId: 'h',
  });
  const mutate = <R, I>(options: MutationOptions<R, Error, I>, value: NoInfer<I>) =>
    queryClient.getMutationCache().build(queryClient, options).execute(value);
  return { queryClient, fetcher, feature, mutate };
}

it('saves the MISA connection with an OTP bound to the exact body and refreshes the provider', async () => {
  const { queryClient, fetcher, feature, mutate } = setup();
  queryClient.setQueryData(einvoiceKeys.provider('s', 'h'), null);
  await mutate(feature.requestSaveMutationOptions, input);
  expect(feature.hasProof()).toBe(true);
  await expect(mutate(feature.confirmMutationOptions, '12a456')).rejects.toThrow('OTP must contain six digits');
  const outcome = await mutate(feature.confirmMutationOptions, '123456');
  expect(outcome).toMatchObject({ kind: 'save', provider: { hasSecret: true } });
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(
    calls.map(([url, init]) => [
      url.replace('https://test.invalid/api/einvoice/accommodations/h/provider', ''),
      init.method,
      JSON.parse(String(init.body)),
    ]),
  ).toEqual([
    ['/challenge', 'POST', input],
    ['', 'PUT', { ...input, challengeId: 'ch', code: '123456' }],
  ]);
  expect(queryClient.getQueryState(einvoiceKeys.provider('s', 'h'))?.isInvalidated).toBe(true);
  queryClient.clear();
});

it('keeps the stored secret when all credentials are blank and refuses a partial set', async () => {
  const { fetcher, feature, mutate } = setup();
  await mutate(feature.requestSaveMutationOptions, { ...input, clientId: '', clientSecret: '', password: '' });
  expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({
    endpoint: input.endpoint,
    enabled: true,
    taxCode: '0101',
    username: 'ketoan',
  });
  await expect(mutate(feature.requestSaveMutationOptions, { ...input, password: '' })).rejects.toThrow();
  await expect(mutate(feature.requestSaveMutationOptions, { ...input, endpoint: 'ftp://x' })).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('tests the connection without OTP and rejects a changed session before transport', async () => {
  const scope = { current: 's' };
  const { fetcher, feature, mutate } = setup(scope);
  const outcome = await mutate(feature.testMutationOptions, undefined);
  expect(outcome.connected).toBe(true);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(String(fetcher.mock.calls[0]?.[0])).toContain('/connection-test');
  expect(fetcher.mock.calls[0]?.[1]?.body).toBeUndefined();
  scope.current = 'other';
  await expect(mutate(feature.testMutationOptions, undefined)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledOnce();
});
