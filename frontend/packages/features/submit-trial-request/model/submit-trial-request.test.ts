import { describe, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { submitTrialRequest, trialRequestFailure, TrialRequestError } from '../api/submit-trial-request-api';
import { invalidTrialRequestFields, trialRequestInput } from './submit-trial-request.schema';

const valid = { fullName: ' Nguyễn Văn A ', phone: '0901234567', email: 'a@example.test', need: 'Dùng thử 10 phòng' };

describe('trial request draft', () => {
  it('trims fields and drops an empty note', () => {
    expect(trialRequestInput({ ...valid, note: '  ' }, 'token')).toEqual({
      fullName: 'Nguyễn Văn A',
      phone: '0901234567',
      email: 'a@example.test',
      need: 'Dùng thử 10 phòng',
      captchaToken: 'token',
    });
    expect(trialRequestInput({ ...valid, note: ' xem demo ' }, 'token')?.note).toBe('xem demo');
  });
  it.each([
    ['blank name', { ...valid, fullName: ' ' }],
    ['missing phone', { ...valid, phone: '' }],
    ['email without @', { ...valid, email: 'a.example.test' }],
    ['blank need', { ...valid, need: '' }],
    ['name over 120', { ...valid, fullName: 'a'.repeat(121) }],
    ['phone over 32', { ...valid, phone: '1'.repeat(33) }],
    ['email over 254', { ...valid, email: `${'a'.repeat(250)}@b.cd` }],
    ['need over 500', { ...valid, need: 'a'.repeat(501) }],
    ['note over 2000', { ...valid, note: 'a'.repeat(2001) }],
  ])('rejects %s before any request', (_, draft) => {
    expect(trialRequestInput(draft, 'token')).toBeNull();
  });
  it('accepts values at the backend limits, measured after trimming', () => {
    const atLimits = {
      fullName: ` ${'a'.repeat(120)} `,
      phone: '1'.repeat(32),
      email: `${'a'.repeat(248)}@b.cde`,
      need: 'a'.repeat(500),
      note: 'a'.repeat(2000),
    };
    expect(invalidTrialRequestFields(atLimits)).toEqual([]);
  });
  it('names every rejected field in form order', () => {
    expect(invalidTrialRequestFields(valid)).toEqual([]);
    expect(invalidTrialRequestFields({ ...valid, need: '', email: 'no-at' })).toEqual(['email', 'need']);
    expect(invalidTrialRequestFields({ fullName: '', phone: '', email: '', need: '', note: '' })).toEqual([
      'fullName',
      'phone',
      'email',
      'need',
    ]);
  });
  it.each([
    ['SUPPORT_CAPTCHA_FAILED', 'captcha'],
    ['SUPPORT_CAPTCHA_UNAVAILABLE', 'unavailable'],
    ['HTTP_503', 'request'],
    ['SUPPORT_INVALID_INPUT', 'request'],
    ['NETWORK', 'request'],
  ])('shows the %s rejection as %s', (code, reason) => {
    expect(trialRequestFailure(new TrialRequestError(code, 'x'))).toBe(reason);
  });
  it('treats an unknown thrown value as a generic failure', () => {
    expect(trialRequestFailure(new Error('boom'))).toBe('request');
  });
});

describe('trial request submission', () => {
  const input = { fullName: 'A', phone: '1', email: 'a@b', need: 'n', captchaToken: 'token' };
  const client = (fetcher: typeof fetch) => createHttpClient({ baseUrl: 'https://stayflow.test', fetcher });

  it('posts JSON to the public same-origin support route and returns the acknowledgement', async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ id: 'id', code: 'TR-1', status: 'OPEN', createdAt: '2026-09-23T00:00:00Z' }, { status: 201 }),
    );
    await expect(submitTrialRequest(client(fetcher), input)).resolves.toMatchObject({ code: 'TR-1', status: 'OPEN' });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://stayflow.test/api/support/trial-requests');
    expect(init.method).toBe('POST');
    const headers = new Headers(init.headers);
    expect(headers.get('content-type')).toBe('application/json');
    expect(headers.get('accept')).toBe('application/json');
    expect(headers.has('authorization')).toBe(false);
    expect(init.body).toBe(JSON.stringify(input));
  });
  it('surfaces the backend error code and message', async () => {
    const fetcher = async () => Response.json({ code: 'SUPPORT_INVALID_INPUT', message: 'bad' }, { status: 400 });
    await expect(submitTrialRequest(client(fetcher), input)).rejects.toMatchObject({
      name: 'TrialRequestError',
      code: 'SUPPORT_INVALID_INPUT',
      message: 'bad',
    });
  });
  it('maps a non-JSON failure, a network failure and a malformed acknowledgement to typed errors', async () => {
    await expect(
      submitTrialRequest(
        client(async () => new Response('gateway', { status: 502 })),
        input,
      ),
    ).rejects.toMatchObject({ code: 'HTTP_502' });
    const offline = async () => {
      throw new TypeError('offline');
    };
    await expect(submitTrialRequest(client(offline), input)).rejects.toMatchObject({ code: 'NETWORK' });
    await expect(
      submitTrialRequest(
        client(async () => Response.json({ id: 1 }, { status: 201 })),
        input,
      ),
    ).rejects.toMatchObject({ code: 'MALFORMED' });
    await expect(
      submitTrialRequest(
        client(async () => new Response('', { status: 201 })),
        input,
      ),
    ).rejects.toMatchObject({ code: 'MALFORMED' });
  });
  it('does not turn a cancelled submission into a trial request failure', async () => {
    const controller = new AbortController();
    controller.abort();
    const error = await submitTrialRequest(client(vi.fn()), input, controller.signal).catch((value: unknown) => value);
    expect(error).not.toBeInstanceOf(TrialRequestError);
  });
});
