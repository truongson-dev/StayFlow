import { describe, expect, it, vi } from 'vitest';
import { createAppRuntime } from '../providers/runtime';
import { createAuthenticationController } from './authentication-controller';

// Controller feedback imports the public Shared API, which also exports the native keyboard hook.
vi.mock('react-native', () => ({ Keyboard: {} }));

const response = (data: unknown) => new Response(JSON.stringify(data));
const authenticated = {
  status: 'AUTHENTICATED',
  serverTime: '2029-12-31T23:45:00Z',
  accessToken: 'owner-access',
  refreshToken: 'owner-refresh',
  expiresAt: '2030-01-01T00:00:00Z',
  tokenType: 'Bearer',
};

function setup(fetcher: typeof fetch) {
  const runtime = createAppRuntime({ apiBaseUrl: 'https://example.invalid' }, { fetcher });
  let time = 0;
  const controller = createAuthenticationController(runtime, () => time);
  const advance = () => {
    time += 61000;
    controller.tick();
  };
  const credentials = () => {
    controller.field('email', 'staff@example.test');
    controller.field('password', 'password');
  };
  return { runtime, controller, advance, credentials };
}
describe('mobile M01-M05 coordination with real package features', () => {
  it.each([400, 401])(
    'keeps rejected credentials on the login form (%s), without an OTP or session',
    async (status) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('{}', { status }));
      const { controller, runtime, credentials } = setup(fetcher);
      try {
        credentials();
        await controller.submit();
        expect(controller.getSnapshot()).toMatchObject({
          step: 'sign-in',
          busy: false,
          error: { key: 'Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.' },
        });
        expect(runtime.sessionStore.getState().session).toBeNull();
        expect(runtime.signIn.store.getState().challengeId).toBeNull();
        expect(fetcher).toHaveBeenCalledOnce();
      } finally {
        controller.dispose();
        runtime.queryClient.clear();
      }
    },
  );
  it('uses password-proven OTP transport and creates a login without starting a duty', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ challengeId: 'login-1' }))
      .mockResolvedValueOnce(response(authenticated));
    const { controller, runtime, credentials } = setup(fetcher);
    credentials();
    await controller.submit();
    expect(controller.getSnapshot().step).toBe('verify-login');
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('/api/authentication/otp/request');
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
      email: 'staff@example.test',
      password: 'password',
    });
    for (const code of ['0042', '12345', '1234567']) {
      controller.field('code', code);
      expect(controller.getSnapshot().submittable).toBe(false);
      await controller.submit();
    }
    expect(fetcher).toHaveBeenCalledTimes(1);
    controller.field('code', '000042');
    await controller.submit();
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toEqual({ challengeId: 'login-1', code: '000042' });
    expect(controller.getSnapshot().step).toBe('verified');
    expect(controller.getSnapshot().fields.password).toBe('');
    expect(runtime.sessionStore.getState().session?.accessToken).toBe(authenticated.accessToken);
    expect(fetcher).toHaveBeenCalledTimes(2);
    controller.dispose();
  });
  it('reports the sign-in code as verifying only while it is checked, not while a new code is sent', async () => {
    let answer: (value: Response) => void = () => {};
    const held = () => new Promise<Response>((done) => (answer = done));
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ challengeId: 'login-1' }))
      .mockImplementationOnce(held)
      .mockImplementationOnce(held);
    const { controller, credentials, advance } = setup(fetcher);
    credentials();
    await controller.submit();
    advance();
    const resending = controller.resend();
    expect(controller.getSnapshot()).toMatchObject({ busy: true, verifying: false });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    answer(response({ challengeId: 'login-2' }));
    await resending;
    controller.field('code', '000042');
    const verifying = controller.submit();
    // The runtime serializes the transition first; the view follows the feature once its request starts.
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    expect(controller.getSnapshot()).toMatchObject({ busy: true, verifying: true });
    answer(new Response('{}', { status: 401 }));
    await verifying;
    expect(controller.getSnapshot()).toMatchObject({ step: 'verify-login', busy: false, verifying: false });
    controller.dispose();
  });
  it('passes recovery code and matching contract-valid password together; invalid code returns to M04', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ challengeId: 'recovery-1' }))
      .mockResolvedValueOnce(new Response('{}', { status: 400 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { controller } = setup(fetcher);
    controller.forgot();
    controller.field('recoveryEmail', 'staff@example.test');
    await controller.submit();
    controller.field('code', '000042');
    await controller.submit();
    expect(controller.getSnapshot().step).toBe('new-password');
    expect(fetcher).toHaveBeenCalledTimes(1);
    controller.field('newPassword', 'short');
    controller.field('confirmation', 'short');
    await controller.submit();
    expect(fetcher).toHaveBeenCalledTimes(1);
    controller.field('newPassword', 'validpassword12');
    controller.field('confirmation', 'validpassword12');
    await controller.submit();
    expect(controller.getSnapshot().step).toBe('verify-recovery');
    expect(controller.getSnapshot().fields.newPassword).toBe('');
    controller.field('code', '000043');
    await controller.submit();
    controller.field('newPassword', 'validpassword12');
    controller.field('confirmation', 'validpassword12');
    await controller.submit();
    expect(controller.getSnapshot().step).toBe('password-updated');
    expect(JSON.parse(String(fetcher.mock.calls[2]?.[1]?.body))).toEqual({
      challengeId: 'recovery-1',
      code: '000043',
      password: 'validpassword12',
    });
    expect(controller.getSnapshot().fields.code).toBe('');
    controller.dispose();
  });
  it('honors server cooldown and blocks double submit without requiring hotel configuration', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{}', { status: 429, headers: { 'Retry-After': '60' } }))
      .mockResolvedValueOnce(response({ challengeId: 'retry' }));
    const { controller, credentials, advance } = setup(fetcher);
    credentials();
    await Promise.all([controller.submit(), controller.submit()]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot()).toMatchObject({
      resendSeconds: 60,
      submittable: true,
      error: { key: 'Gửi lại sau {0} giây', values: [60] },
    });
    // Pressing during the wait sends nothing; it only keeps the live countdown on screen.
    await controller.submit();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().error).toEqual({ key: 'Gửi lại sau {0} giây', values: [60] });
    advance();
    expect(controller.getSnapshot().error).toBeNull();
    await controller.submit();
    expect(controller.getSnapshot().step).toBe('verify-login');
    // The code just sent starts the resend wait; a press shows when it ends instead of being blocked silently.
    await controller.resend();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot().error).toEqual({ key: 'Gửi lại sau {0} giây', values: [60] });
    controller.dispose();
  });
  it('takes the resend wait message off screen while the code is verified', async () => {
    let verified: (value: Response) => void = () => undefined;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ challengeId: 'login' }))
      .mockImplementationOnce(() => new Promise((done) => (verified = done)));
    const { controller, credentials } = setup(fetcher);
    credentials();
    await controller.submit();
    await controller.resend();
    expect(controller.getSnapshot().error).toEqual({ key: 'Gửi lại sau {0} giây', values: [60] });
    controller.field('code', '000042');
    const verifying = controller.submit();
    await vi.waitFor(() => expect(controller.getSnapshot().verifying).toBe(true));
    expect(controller.getSnapshot().error).toBeNull();
    verified(new Response('{}', { status: 400 }));
    await verifying;
    // The wait goes on: a resend press during it still only says when.
    await controller.resend();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot().error).toEqual({ key: 'Gửi lại sau {0} giây', values: [60] });
    controller.dispose();
  });
  it('lets the next sign-in get a code at once after the verified session signs out', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/otp/request')) return response({ challengeId: 'login' });
      if (url.endsWith('/otp/verify')) return response(authenticated);
      return new Response(null, { status: 204 });
    });
    const { controller, credentials } = setup(fetcher);
    controller.connect();
    credentials();
    await controller.submit();
    controller.field('code', '000042');
    await controller.submit();
    expect(controller.getSnapshot().step).toBe('verified');
    await controller.back();
    expect(controller.getSnapshot().step).toBe('sign-in');
    const requests = () => fetcher.mock.calls.filter(([url]) => String(url).endsWith('/otp/request')).length;
    // The used code ended its wait: the same account gets a new code without a countdown.
    credentials();
    await controller.submit();
    expect(requests()).toBe(2);
    expect(controller.getSnapshot()).toMatchObject({ step: 'verify-login', error: null });
    controller.dispose();
  });
  it('holds only the email the server refused, never another account', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{}', { status: 429, headers: { 'Retry-After': '60' } }))
      .mockResolvedValueOnce(response({ challengeId: 'other' }));
    const { controller, credentials } = setup(fetcher);
    credentials();
    await controller.submit();
    expect(controller.getSnapshot().resendSeconds).toBe(60);
    controller.field('email', 'other@example.test');
    expect(controller.getSnapshot()).toMatchObject({ resendSeconds: 0, error: null });
    await controller.submit();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot().step).toBe('verify-login');
    controller.dispose();
  });
  it('does not revive an abandoned request and reconnects after effect replay', async () => {
    let resolve!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { controller, credentials } = setup(fetcher);
    credentials();
    const request = controller.submit();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    controller.dispose();
    controller.connect();
    resolve(response({ challengeId: 'stale' }));
    await request;
    expect(controller.getSnapshot()).toMatchObject({ step: 'sign-in', busy: false });
    expect(controller.getSnapshot().fields.password).toBe('');
    controller.dispose();
  });
});

it('shows a server compatibility error and returns to login for OTP success missing serverTime', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(response({ challengeId: 'login' }))
    .mockResolvedValueOnce(response({ ...authenticated, serverTime: undefined }));
  const { controller, credentials, runtime } = setup(fetcher);
  credentials();
  await controller.submit();
  controller.field('code', '000042');
  await controller.submit();
  expect(controller.getSnapshot()).toMatchObject({ step: 'sign-in', busy: false });
  expect(controller.getSnapshot().error?.key).toContain('Phản hồi máy chủ không tương thích');
  expect(controller.getSnapshot().error?.key).not.toContain('kết nối');
  expect(runtime.sessionStore.getState().session).toBeNull();
  controller.dispose();
});
describe('unified hotel sign-in coordination', () => {
  it.each(['staff@example.test', 'owner@example.test'])(
    'sends the email alone for login and recovery of %s: no role, no hotel entrance type',
    async (email) => {
      const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => response({ challengeId: 'hotel-1' }));
      const { controller } = setup(fetcher);
      controller.field('email', email);
      controller.field('password', 'test-password');
      await controller.submit();
      expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({ email, password: 'test-password' });
      await controller.back();
      controller.forgot();
      await controller.submit();
      expect(controller.getSnapshot().step).toBe('verify-recovery');
      expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toEqual({ email });
      controller.dispose();
    },
  );
  it('does not guess a role or retry after rejected credentials', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('{}', { status: 401 }));
    const { controller, runtime, credentials } = setup(fetcher);
    credentials();
    await controller.submit();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(controller.getSnapshot()).toMatchObject({ step: 'sign-in', busy: false });
    expect(controller.getSnapshot().error).not.toBeNull();
    expect(runtime.sessionStore.getState().session).toBeNull();
    controller.dispose();
  });
});

describe('mobile remembered sign-in email', () => {
  function remembered(saved: string) {
    return { get: vi.fn(async () => saved), set: vi.fn<(email: string) => Promise<void>>(async () => undefined) };
  }
  it('restores the kept email and keeps the email the server accepted', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response({ challengeId: 'login-1' }));
    const runtime = createAppRuntime({ apiBaseUrl: 'https://example.invalid' }, { fetcher });
    const store = remembered('kept@example.test');
    const controller = createAuthenticationController(runtime, () => 0, store);
    controller.connect();
    await vi.waitFor(() => expect(controller.getSnapshot().rememberEmail).toBe(true));
    expect(controller.getSnapshot().fields.email).toBe('kept@example.test');
    controller.field('email', ' staff@example.test ');
    controller.field('password', 'password');
    await controller.submit();
    expect(controller.getSnapshot().step).toBe('verify-login');
    expect(store.set).toHaveBeenCalledWith('staff@example.test');
    controller.dispose();
  });
  it('does not overwrite a typed email and forgets the kept one when unchecked', async () => {
    const runtime = createAppRuntime({ apiBaseUrl: 'https://example.invalid' }, { fetcher: vi.fn<typeof fetch>() });
    const store = remembered('kept@example.test');
    const controller = createAuthenticationController(runtime, () => 0, store);
    controller.field('email', 'typed@example.test');
    controller.connect();
    await vi.waitFor(() => expect(controller.getSnapshot().rememberEmail).toBe(true));
    expect(controller.getSnapshot().fields.email).toBe('typed@example.test');
    controller.rememberEmail(false);
    expect(controller.getSnapshot().rememberEmail).toBe(false);
    expect(store.set).toHaveBeenCalledWith('');
    controller.dispose();
  });
  it('keeps nothing when the choice is off and reports a failed save', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response({ challengeId: 'login-1' }));
    const runtime = createAppRuntime({ apiBaseUrl: 'https://example.invalid' }, { fetcher });
    const store = remembered('');
    const controller = createAuthenticationController(runtime, () => 0, store);
    controller.connect();
    controller.rememberEmail(true);
    store.set.mockRejectedValueOnce(new Error('storage'));
    controller.field('email', 'staff@example.test');
    controller.field('password', 'password');
    await controller.submit();
    expect(store.set).toHaveBeenCalledWith('staff@example.test');
    await vi.waitFor(() =>
      expect(controller.getSnapshot().notice).toEqual({ key: 'Không thể lưu tùy chọn trên thiết bị này.' }),
    );
    controller.dispose();
  });
});

it.each([
  [401, 'AUTHENTICATION_FAILED', 'Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.'],
  [400, 'INVALID_INPUT', 'Thông tin nhập chưa hợp lệ. Vui lòng kiểm tra lại các trường.'],
  [503, 'AUTHENTICATION_UNAVAILABLE', 'Hệ thống tạm thời không khả dụng. Vui lòng thử lại sau.'],
  [500, 'INTERNAL_ERROR', 'Hệ thống tạm thời không khả dụng. Vui lòng thử lại sau.'],
  [429, 'OTP_COOLDOWN', 'Gửi lại sau {0} giây'],
] as const)('describes login HTTP %s / %s without mentioning OTP', async (status, code, message) => {
  const { controller, credentials } = setup(
    vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ code }), { status })),
  );
  credentials();
  await controller.submit();
  expect(controller.getSnapshot().error?.key).toBe(message);
});
it('distinguishes a transport failure from rejected credentials', async () => {
  const { controller, credentials } = setup(vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch')));
  credentials();
  await controller.submit();
  expect(controller.getSnapshot().error?.key).toBe(
    'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.',
  );
});
