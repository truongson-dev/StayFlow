import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { paymentQrMutationOptions } from './subscription-actions';

const revision = '11111111-1111-4111-8111-111111111111';
const input = { kind: 'save' as const, label: 'StayFlow', imageBase64: 'aGVsbG8=', expectedRevision: revision };
function setup(fetcher: typeof fetch, getScope: () => string | null = () => 'session') {
  return paymentQrMutationOptions({
    client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
    queryClient: new QueryClient(),
    sessionScope: 'session',
    getScope,
    target: { kind: 'agency', id: 'agency-a' },
  });
}
describe('payment QR mutations', () => {
  it('passes the exact expected revision and does not call payment or activation endpoints', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ qr: null }), { status: 200 }));
    const mutation = setup(fetcher);
    await mutation.mutationFn!(input, {} as never);
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, request] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe('https://example.test/api/subscriptions/payment-qrs/agencies/agency-a');
    expect(request?.method).toBe('PUT');
    expect(JSON.parse(String(request?.body))).toEqual({
      label: 'StayFlow',
      imageBase64: 'aGVsbG8=',
      expectedRevision: revision,
    });
  });
  it('rejects stale edits without retrying or reporting success', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ code: 'PAYMENT_QR_CHANGED' }), { status: 409 }));
    const mutation = setup(fetcher);
    await expect(mutation.mutationFn!(input, {} as never)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(mutation.retry).toBe(false);
  });
  it('refuses to mutate using a changed session', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const mutation = setup(fetcher, () => 'new-session');
    await expect(mutation.mutationFn!(input, {} as never)).rejects.toThrow('Session changed');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('requires an expected revision when deleting', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const mutation = setup(fetcher);
    await expect(mutation.mutationFn!({ kind: 'delete', expectedRevision: '' }, {} as never)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
