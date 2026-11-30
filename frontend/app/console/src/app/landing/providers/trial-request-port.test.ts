import { describe, expect, it, vi } from 'vitest';
import { createTrialRequestPort } from './trial-request-port';

const valid = {
  fullName: ' Nguyễn Văn A ',
  note: '',
  phone: '0901234567',
  email: 'a@example.test',
  need: 'Dùng thử 10 phòng',
};

describe('trial request port', () => {
  it('validates the form with the feature rules', () => {
    const port = createTrialRequestPort('https://stayflow.test', vi.fn());
    expect(port.invalidFields(valid)).toEqual([]);
    expect(port.invalidFields({ ...valid, need: '', email: 'no-at' })).toEqual(['email', 'need']);
    expect(port.invalidFields({ ...valid, note: 'a'.repeat(2001) })).toEqual(['note']);
    expect(port.invalidFields({ fullName: '', phone: '', email: '', need: '', note: '' })).toEqual([
      'fullName',
      'phone',
      'email',
      'need',
    ]);
  });
  it('posts the trimmed form to the same-origin public route', async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ id: 'id', code: 'TR-1', status: 'OPEN', createdAt: '2026-09-23T00:00:00Z' }, { status: 201 }),
    );
    const port = createTrialRequestPort('https://stayflow.test', fetcher, () => 'ko');
    const draft = { ...valid, note: '  ' };
    await port.submit(draft, 'token', new AbortController().signal);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://stayflow.test/api/support/trial-requests');
    expect(new Headers(init.headers).get('accept-language')).toBe('ko');
    expect(init.body).toBe(
      JSON.stringify({
        fullName: 'Nguyễn Văn A',
        phone: '0901234567',
        email: 'a@example.test',
        need: 'Dùng thử 10 phòng',
        captchaToken: 'token',
      }),
    );
  });
  it.each([
    [{ code: 'SUPPORT_CAPTCHA_FAILED' }, 400, 'captcha'],
    [{ code: 'SUPPORT_CAPTCHA_UNAVAILABLE' }, 503, 'unavailable'],
    [
      { code: 'SUPPORT_TRIAL_DUPLICATE', message: 'This email or phone already has a trial request in progress' },
      409,
      'duplicate',
    ],
    [{ code: 'SUPPORT_INVALID_INPUT' }, 400, 'request'],
  ])('classifies %o as %s', async (body, status, reason) => {
    const port = createTrialRequestPort('https://stayflow.test', async () => Response.json(body, { status }));
    const error = await port.submit(valid, 'token', new AbortController().signal).catch((value: unknown) => value);
    expect(port.failure(error)).toBe(reason);
  });
});
