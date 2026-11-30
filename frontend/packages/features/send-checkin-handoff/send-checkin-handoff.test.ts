import { expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { sendCheckinHandoffMutationOptions } from './index';
it('sends only the normalized code and keeps offline failure retry explicit', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ code: 'GUEST_CHECKIN_DESK_OFFLINE' }, { status: 503 }));
  const client = createHttpClient({ baseUrl: 'https://api.example', fetcher });
  const options = sendCheckinHandoffMutationOptions({ client, accommodationId: 'hotel/1' });
  await expect(options.mutationFn!(' ab12cd ', undefined as never)).rejects.toMatchObject({
    error: { code: 'GUEST_CHECKIN_DESK_OFFLINE' },
  });
  expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.example/api/guest/accommodations/hotel%2F1/checkin-handoffs');
  expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
    method: 'POST',
    cache: 'no-store',
    body: JSON.stringify({ code: 'AB12CD' }),
  });
  expect(options.retry).toBe(false);
  expect(options.gcTime).toBe(0);
  await expect(options.mutationFn!('ABCDE', undefined as never)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledOnce();
});
