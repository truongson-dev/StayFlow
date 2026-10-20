import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { voiceControlMutationOptions } from './voice-control';
it('open/close accept backend empty200 and invalidate scoped channel, history, staff activity', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response(''));
  const queryClient = new QueryClient();
  const invalidation = vi.spyOn(queryClient, 'invalidateQueries');
  const actions = voiceControlMutationOptions({
    client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
    queryClient,
    sessionScope: 'actor',
    accommodationId: 'a',
    channelId: 'c',
  });
  await queryClient.getMutationCache().build(queryClient, actions.open).execute(undefined);
  await queryClient.getMutationCache().build(queryClient, actions.close).execute(undefined);
  expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
    'https://api.example/api/communication/accommodations/a/channels/c/voice/open',
    'https://api.example/api/communication/accommodations/a/channels/c/voice/close',
  ]);
  expect(invalidation).toHaveBeenCalledWith({ queryKey: ['voice-session', 'actor', 'a', 'c'] });
  expect(invalidation).toHaveBeenCalledWith({ queryKey: ['staff', 'actor', 'a', 'activities'] });
});
