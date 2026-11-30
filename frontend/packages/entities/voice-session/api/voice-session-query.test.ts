import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { voiceParticipantsQueryOptions, voiceSessionKeys } from './voice-session-query';
it('reads the current roster separately from historical sessions and strips internal provider fields', async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({
      count: 1,
      participants: [{ staffId: 'staff', name: 'Receptionist', providerIdentity: 'private-session' }],
    }),
  );
  const client = createHttpClient({ baseUrl: 'https://api.example', fetcher });
  const queryClient = new QueryClient();
  const options = voiceParticipantsQueryOptions(client, 'actor', 'a /', 'c +');
  expect(await queryClient.fetchQuery(options)).toEqual({
    count: 1,
    participants: [{ staffId: 'staff', name: 'Receptionist' }],
  });
  expect(fetcher.mock.calls[0]?.[0]).toBe(
    'https://api.example/api/communication/accommodations/a%20%2F/channels/c%20%2B/voice/participants',
  );
  expect(fetcher.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  expect(options.refetchInterval).toBeUndefined();
  for (const key of [
    voiceSessionKeys.participants('other', 'a /', 'c +'),
    voiceSessionKeys.participants('actor', 'other', 'c +'),
    voiceSessionKeys.participants('actor', 'a /', 'other'),
  ])
    expect(key).not.toEqual(options.queryKey);
  await queryClient.invalidateQueries({ queryKey: voiceSessionKeys.channel('actor', 'a /', 'c +') });
  expect(queryClient.getQueryState(options.queryKey)?.isInvalidated).toBe(true);
  queryClient.clear();
});

it('accepts an empty roster without reading historical sessions', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ count: 0, participants: [] }));
  const client = createHttpClient({ baseUrl: 'https://api.example', fetcher });
  const queryClient = new QueryClient();
  expect(await queryClient.fetchQuery(voiceParticipantsQueryOptions(client, 'actor', 'a', 'c'))).toEqual({
    count: 0,
    participants: [],
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  queryClient.clear();
});

it.each([401, 403, 404])('does not turn a rejected roster (%i) into an empty successful roster', async (status) => {
  const client = createHttpClient({
    baseUrl: 'https://api.example',
    fetcher: async () => Response.json({ code: 'REJECTED' }, { status }),
  });
  const queryClient = new QueryClient();
  const options = voiceParticipantsQueryOptions(client, 'actor', 'a', 'c');
  await expect(queryClient.fetchQuery({ ...options, retry: false })).rejects.toMatchObject({ error: { status } });
  expect(queryClient.getQueryData(options.queryKey)).toBeUndefined();
  queryClient.clear();
});

it('rejects inconsistent counts so the displayed count and names cannot disagree', async () => {
  const client = createHttpClient({
    baseUrl: 'https://api.example',
    fetcher: async () => Response.json({ count: 2, participants: [] }),
  });
  const queryClient = new QueryClient();
  await expect(
    queryClient.fetchQuery({ ...voiceParticipantsQueryOptions(client, 'actor', 'a', 'c'), retry: false }),
  ).rejects.toMatchObject({ error: { kind: 'validation' } });
  queryClient.clear();
});
