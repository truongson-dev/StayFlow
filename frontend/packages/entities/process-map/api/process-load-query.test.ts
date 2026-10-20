import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { processLoadQueryOptions, processLoadSchema } from './process-load-query';

const load = {
  processId: 'Process_Checkout',
  days: 7,
  totalCases: 5,
  hours: [
    { hour: 9, good: 2, watch: 0, warn: 1, bad: 0, none: 0 },
    { hour: 11, good: 1, watch: 0, warn: 0, bad: 0, none: 1 },
  ],
};

describe('process load contract', () => {
  it('keeps the hours the server sent and rejects an hour outside the day or a window without days', () => {
    expect(processLoadSchema.parse(load).hours.map((item) => item.hour)).toEqual([9, 11]);
    expect(processLoadSchema.parse({ ...load, hours: [] }).hours).toEqual([]);
    expect(processLoadSchema.safeParse({ ...load, hours: [{ ...load.hours[0], hour: 24 }] }).success).toBe(false);
    expect(processLoadSchema.safeParse({ ...load, days: 0 }).success).toBe(false);
  });

  it('asks for the process and window under the hotel scope', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(load));
    const client = createHttpClient({ baseUrl: 'https://api.test', fetcher });
    const cache = new QueryClient();
    const result = await cache.fetchQuery(
      processLoadQueryOptions(client, 'session', {
        accommodationId: 'h/1',
        processId: 'Process_Checkout',
        period: { days: 7 },
      }),
    );
    expect(result.totalCases).toBe(5);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(
      'https://api.test/api/analytic/accommodations/h%2F1/process-load?processId=Process_Checkout&days=7',
    );
    cache.clear();
  });
});
