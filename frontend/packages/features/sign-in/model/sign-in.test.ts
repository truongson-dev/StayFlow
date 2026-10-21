import { describe, expect, it, vi } from 'vitest';
import { createSessionStore } from '@repo/entities/session';
import { ApiRequestError, createHttpClient, createQueryClient } from '@repo/shared/api';
import {
  createSignIn,
  emailOtpCodeSchema,
  requestEmailOtpSchema,
  SignInSupersededError,
  type RequestEmailOtpInput,
  type SignIn,
  type SignInDependencies,
} from '../index';

const tokens = {
  status: 'AUTHENTICATED' as const,
  accessToken: 'access',
  refreshToken: 'refresh',
  expiresAt: '2030-01-01T00:00:00Z',
  serverTime: '2029-12-31T23:45:00Z',
  tokenType: 'Bearer',
};
const ownerResponse = tokens;
const owner = { type: 'OWNER' as const, email: 'owner@example.test', password: 'password' };
const staff = { ...owner, type: 'STAFF' as const };
const ownerRole = {
  type: 'OWNER' as const,
  hotelName: 'Lampham Luxury hotel',
  otherHotelCount: 1,
  agencyName: null,
  staffRoleCodes: [],
};
const agencyRole = {
  type: 'AGENCY' as const,
  hotelName: null,
  otherHotelCount: 0,
  agencyName: 'DiiD Partners',
  staffRoleCodes: [],
};
const staffRole = {
  type: 'STAFF' as const,
  hotelName: 'Sông Hàn Riverside',
  otherHotelCount: 0,
  agencyName: null,
  staffRoleCodes: ['manager'],
};
const response = (body: unknown) => new Response(JSON.stringify(body));
const challenge = (challengeId = 'otp-1') => response({ challengeId });

/** Password proof, then the emailed code: the only sign-in transport for every account type. */
async function verified(signIn: SignIn, input: RequestEmailOtpInput = staff) {
  await signIn.requestEmailOtp(input);
  return signIn.verifyEmailOtp('000042');
}

function setup(fetcher: typeof fetch) {
  const sessionStore = createSessionStore();
  const queryClient = createQueryClient();
  const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher });
  return { sessionStore, queryClient, signIn: createSignIn({ client, sessionStore, queryClient }) };
}

describe('source-backed sign-in workflow', () => {
  it('resolves only proven choices without requesting OTP and submits the explicit selection later', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ roles: [ownerRole, agencyRole] }))
      .mockResolvedValueOnce(challenge());
    const { signIn, sessionStore } = setup(fetcher);
    expect(await signIn.resolveConsoleAccounts({ email: owner.email, password: owner.password })).toEqual([
      ownerRole,
      agencyRole,
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(signIn.store.getState().challengeId).toBeNull();
    expect(sessionStore.getState().session).toBeNull();
    await signIn.requestEmailOtp({ ...owner, type: 'AGENCY' });
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)).type).toBe('AGENCY');
  });

  it('discards delayed account choices after reset and keeps credentials out of store', async () => {
    let finish!: (value: Response) => void;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    const { signIn } = setup(fetcher);
    const request = signIn.resolveConsoleAccounts({ email: owner.email, password: owner.password });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    signIn.reset();
    finish(response({ roles: [ownerRole] }));
    await expect(request).rejects.toBeInstanceOf(SignInSupersededError);
    expect(signIn.store.getState()).toEqual({ status: 'idle', challengeId: null });
  });

  it.each([
    { roles: [] },
    { roles: [{ ...ownerRole, type: 'ADMIN' }] },
    { roles: [ownerRole, ownerRole] },
    { roles: [{ type: 'OWNER' }] },
    { accountTypes: ['OWNER'] },
    { roles: [ownerRole, agencyRole, staffRole, { ...staffRole, hotelName: 'Another' }] },
  ])('rejects malformed or forbidden Console choices %j', async (body) => {
    const { signIn } = setup(vi.fn<typeof fetch>().mockResolvedValue(response(body)));
    await expect(
      signIn.resolveConsoleAccounts({ email: owner.email, password: owner.password }),
    ).rejects.toBeInstanceOf(ApiRequestError);
    expect(signIn.store.getState().challengeId).toBeNull();
  });

  it('requests the unified hotel entrance without naming a role or a hotel', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(challenge());
    const { signIn } = setup(fetcher);
    const input = { email: 'hotel@example.test', password: 'password' };
    await signIn.requestEmailOtp(input);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual(input);
    // A hotel scope is a legacy hint of older apps: it is never sent, and the entrance type is never HOTEL.
    expect(requestEmailOtpSchema.parse({ ...input, accommodationId: 'hotel' })).toEqual(input);
    expect(requestEmailOtpSchema.safeParse({ ...input, type: 'HOTEL' }).success).toBe(false);
  });

  it('disconnects on cleanup and restores exactly one observer after effect replay', () => {
    const { signIn, sessionStore } = setup(vi.fn<typeof fetch>());
    const changed = vi.fn();
    const stopObserving = signIn.store.subscribe(changed);
    signIn.connect();
    signIn.dispose();
    signIn.dispose();
    sessionStore.getState().clear();
    expect(changed).not.toHaveBeenCalled();
    signIn.connect();
    changed.mockClear();
    signIn.connect();
    sessionStore.getState().clear();
    expect(changed).toHaveBeenCalledOnce();
    signIn.dispose();
    changed.mockClear();
    sessionStore.getState().clear();
    expect(changed).not.toHaveBeenCalled();
    stopObserving();
  });

  it('forgets an OTP challenge if the session changed while disconnected', async () => {
    const { signIn, sessionStore } = setup(vi.fn<typeof fetch>().mockResolvedValueOnce(challenge()));
    await signIn.requestEmailOtp(staff);
    signIn.dispose();
    sessionStore.getState().clear();
    expect(signIn.store.getState().challengeId).toBe('otp-1');
    signIn.connect();
    expect(signIn.store.getState()).toEqual({ status: 'idle', challengeId: null });
    signIn.dispose();
  });

  it('authenticates an owner by email OTP and clears the previous identity cache', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(challenge())
      .mockResolvedValueOnce(response(ownerResponse));
    const { signIn, sessionStore, queryClient } = setup(fetcher);
    queryClient.setQueryData(['old-user'], { private: true });
    await signIn.requestEmailOtp(owner);
    expect(queryClient.getQueryData(['old-user'])).toBeUndefined();
    expect(sessionStore.getState().session).toBeNull();
    expect((await signIn.verifyEmailOtp('000042')).status).toBe('AUTHENTICATED');
    expect(sessionStore.getState().session).toEqual(tokens);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual(owner);
    expect(JSON.stringify(signIn.store.getState())).not.toContain('password');
  });

  it.each(['OWNER', 'AGENCY', 'ADMIN'] as const)(
    'requests the %s OTP with its type and no hotel scope, then ends sign-in without a work shift',
    async (type) => {
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(challenge())
        .mockResolvedValueOnce(response(ownerResponse));
      const { signIn, sessionStore } = setup(fetcher);
      await signIn.requestEmailOtp({ ...owner, type });
      const body: unknown = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
      expect(body).toEqual({ type, email: owner.email, password: owner.password });
      expect(body).not.toHaveProperty('accommodationId');
      await signIn.verifyEmailOtp('000042');
      expect(signIn.store.getState()).toEqual({ status: 'authenticated', challengeId: null });
      expect(sessionStore.getState().session).toEqual(tokens);
      expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
        '/api/authentication/otp/request',
        '/api/authentication/otp/verify',
      ]);
    },
  );

  it('authenticates staff immediately without starting or resuming duty', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(challenge()).mockResolvedValueOnce(response(tokens));
    const { signIn, sessionStore } = setup(fetcher);
    expect((await verified(signIn)).status).toBe('AUTHENTICATED');
    expect(sessionStore.getState().session).toEqual(tokens);
    expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      '/api/authentication/otp/request',
      '/api/authentication/otp/verify',
    ]);
    expect(signIn.store.getState()).toEqual({ status: 'authenticated', challengeId: null });
  });

  it.each(['OWNER', 'AGENCY', 'STAFF', 'ADMIN'] as const)(
    'sends the %s role the person picked, and nothing else',
    (type) => {
      expect(requestEmailOtpSchema.parse({ ...owner, type, accommodationId: 'hotel-a' })).toEqual({ ...owner, type });
    },
  );

  it('rejects unsupported credential scopes before transport', async () => {
    expect(requestEmailOtpSchema.safeParse({ ...owner, type: 'GUEST' }).success).toBe(false);
    expect(requestEmailOtpSchema.safeParse({ email: owner.email, password: owner.password }).success).toBe(true);
    expect(requestEmailOtpSchema.safeParse({ email: 'not-an-email', password: owner.password }).success).toBe(false);
    const fetcher = vi.fn<typeof fetch>();
    const { signIn } = setup(fetcher);
    await expect(signIn.requestEmailOtp({ ...owner, password: '' })).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('accepts exactly six OTP digits', () => {
    expect(emailOtpCodeSchema.safeParse('000042').success).toBe(true);
    expect(emailOtpCodeSchema.safeParse('12345').success).toBe(false);
    expect(emailOtpCodeSchema.safeParse('1234567').success).toBe(false);
    expect(emailOtpCodeSchema.safeParse('0042').success).toBe(false);
  });

  it('cannot resurrect an owner session when OTP verification resolves after logout', async () => {
    let resolveResponse!: (value: Response) => void;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(challenge())
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveResponse = resolve;
          }),
      );
    const { signIn, sessionStore } = setup(fetcher);
    await signIn.requestEmailOtp(owner);
    const request = signIn.verifyEmailOtp('000042');
    const rejected = expect(request).rejects.toBeInstanceOf(SignInSupersededError);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    sessionStore.getState().clear();
    resolveResponse(response(ownerResponse));
    await rejected;
    expect(sessionStore.getState().session).toBeNull();
  });

  it('lets the newer credential attempt win if responses arrive out of order', async () => {
    let resolveOld!: (value: Response) => void;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOld = resolve;
          }),
      )
      .mockResolvedValueOnce(challenge('otp-2'))
      .mockResolvedValueOnce(response({ ...ownerResponse, accessToken: 'new-access' }));
    const { signIn, sessionStore } = setup(fetcher);
    const old = signIn.requestEmailOtp(owner);
    const rejected = expect(old).rejects.toBeInstanceOf(SignInSupersededError);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await signIn.requestEmailOtp(owner);
    resolveOld(challenge('obsolete'));
    await rejected;
    expect(signIn.store.getState().challengeId).toBe('otp-2');
    await signIn.verifyEmailOtp('000042');
    expect(JSON.parse(String(fetcher.mock.calls[2]?.[1]?.body))).toEqual({ challengeId: 'otp-2', code: '000042' });
    expect(sessionStore.getState().session?.accessToken).toBe('new-access');
  });
});

describe('password-proven email OTP sign-in', () => {
  it('omits Bearer, retains no password/code, and establishes the session without a duty request', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ challengeId: 'otp-1' }))
      .mockResolvedValueOnce(response(tokens));
    const { signIn, sessionStore } = setup(fetcher);
    await signIn.requestEmailOtp(staff);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual(staff);
    expect(signIn.store.getState().challengeId).toBe('otp-1');
    await signIn.verifyEmailOtp('000042');
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toEqual({ challengeId: 'otp-1', code: '000042' });
    expect(signIn.store.getState().challengeId).toBeNull();
    await expect(signIn.verifyEmailOtp('000042')).rejects.toThrow('No pending');
    expect(sessionStore.getState().session).toEqual(tokens);
    expect(JSON.stringify(signIn.store.getState())).not.toContain('password');
    expect(JSON.stringify(signIn.store.getState())).not.toContain('000042');
  });
  it('supports authenticated OTP responses and refuses malformed code before transport', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ challengeId: 'otp-1' }))
      .mockResolvedValueOnce(response(ownerResponse));
    const { signIn, sessionStore } = setup(fetcher);
    await signIn.requestEmailOtp(staff);
    for (const code of ['', '123', '0042', '12345', '1234567', '12345678', '12a456', ' 00042', '000042 ']) {
      await expect(signIn.verifyEmailOtp(code)).rejects.toThrow();
    }
    expect(fetcher).toHaveBeenCalledOnce();
    await signIn.verifyEmailOtp('000042');
    expect(sessionStore.getState().session).toEqual(tokens);
  });
  it('retains normalized cooldown metadata without silently retrying', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('{"code":"OTP_COOLDOWN"}', { status: 429, headers: { 'Retry-After': '60' } }),
    );
    const { signIn } = setup(fetcher);
    await expect(signIn.requestEmailOtp(staff)).rejects.toMatchObject({
      error: { status: 429, retryAfterSeconds: 60 },
    });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(signIn.store.getState().challengeId).toBeNull();
  });
  it('blocks concurrent OTP replay and discards completion after the session changes', async () => {
    let resolve!: (value: Response) => void;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ challengeId: 'otp-1' }))
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      );
    const { signIn, sessionStore } = setup(fetcher);
    await signIn.requestEmailOtp(staff);
    const pending = signIn.verifyEmailOtp('000042');
    const rejected = expect(pending).rejects.toBeInstanceOf(SignInSupersededError);
    await expect(signIn.verifyEmailOtp('000042')).rejects.toThrow('No pending');
    sessionStore.getState().clear();
    resolve(response(ownerResponse));
    await rejected;
    expect(sessionStore.getState().session).toBeNull();
    expect(signIn.store.getState().challengeId).toBeNull();
  });
  it('an owner OTP request supersedes a pending staff OTP request', async () => {
    let resolve!: (value: Response) => void;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      )
      .mockResolvedValueOnce(challenge('otp-2'))
      .mockResolvedValueOnce(response(ownerResponse));
    const { signIn } = setup(fetcher);
    const pending = signIn.requestEmailOtp(staff);
    const rejected = expect(pending).rejects.toBeInstanceOf(SignInSupersededError);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await verified(signIn, owner);
    resolve(response({ challengeId: 'obsolete' }));
    await rejected;
    expect(signIn.store.getState().status).toBe('authenticated');
    expect(signIn.store.getState().challengeId).toBeNull();
  });
});

it('does not verify a stale OTP after disconnected session transition', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => response({ challengeId: 'otp-1' }));
  const { signIn, sessionStore } = setup(fetcher);
  await signIn.requestEmailOtp(staff);
  signIn.dispose();
  sessionStore.getState().clear();
  await expect(signIn.verifyEmailOtp('000042')).rejects.toBeInstanceOf(SignInSupersededError);
  expect(fetcher).toHaveBeenCalledOnce();
});

it('anchors access expiry to request-start elapsed time, not wall time', async () => {
  let elapsed = 100;
  const sessionStore = createSessionStore(() => elapsed);
  const queryClient = createQueryClient();
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url) => {
      elapsed += 10_000;
      if (String(url).endsWith('/otp/request')) return challenge();
      return response(tokens);
    },
  });
  const signIn = createSignIn({ client, sessionStore, queryClient });
  await verified(signIn);
  expect(sessionStore.accessRemainingMs()).toBe(890_000);
  elapsed += 890_001;
  expect(sessionStore.accessRemainingMs()).toBe(0);
  expect(sessionStore.getState().session?.refreshToken).toBe(tokens.refreshToken);
  signIn.dispose();
});

it.each([ownerResponse])('discards consumed OTP when a success response lacks serverTime', async (payload) => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(response({ challengeId: 'challenge' }))
    .mockResolvedValueOnce(response({ ...payload, serverTime: undefined }));
  const { signIn, sessionStore } = setup(fetcher);
  await signIn.requestEmailOtp(staff);
  await expect(signIn.verifyEmailOtp('000042')).rejects.toMatchObject({ error: { kind: 'validation' } });
  expect(signIn.store.getState()).toMatchObject({ status: 'idle', challengeId: null });
  expect(sessionStore.getState().session).toBeNull();
  await expect(signIn.verifyEmailOtp('000042')).rejects.toThrow('No pending email OTP');
  expect(fetcher).toHaveBeenCalledTimes(2);
});

describe('session preparation after a verified code', () => {
  function prepared(prepareSession: SignInDependencies['prepareSession'], prepareTimeoutMs?: number) {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(challenge()).mockResolvedValueOnce(response(tokens));
    const sessionStore = createSessionStore();
    const queryClient = createQueryClient();
    const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher });
    const signIn = createSignIn({ client, sessionStore, queryClient, prepareSession, prepareTimeoutMs });
    return { signIn, sessionStore };
  }

  it('keeps the code step verifying with a live session until the app has loaded its first screen', async () => {
    let finish!: () => void;
    const prepare = vi.fn(() => new Promise<void>((done) => (finish = done)));
    const { signIn, sessionStore } = prepared(prepare);
    const verifying = verified(signIn, owner);
    await vi.waitFor(() => expect(prepare).toHaveBeenCalledWith({ type: 'OWNER' }));
    expect(sessionStore.getState().session).not.toBeNull();
    expect(signIn.store.getState()).toEqual({ status: 'verifying-otp', challengeId: null });
    finish();
    await verifying;
    expect(signIn.store.getState().status).toBe('authenticated');
  });

  it('ends the wait on a failed preparation and leaves the failure to the signed-in screen', async () => {
    const { signIn, sessionStore } = prepared(() => Promise.reject(new Error('rights unavailable')));
    await expect(verified(signIn, owner)).resolves.toMatchObject({ accessToken: 'access' });
    expect(signIn.store.getState().status).toBe('authenticated');
    expect(sessionStore.getState().session).not.toBeNull();
  });

  it('ends the wait when the preparation throws before returning a promise', async () => {
    const { signIn, sessionStore } = prepared(() => {
      throw new Error('no runtime');
    });
    await expect(verified(signIn, owner)).resolves.toMatchObject({ accessToken: 'access' });
    expect(signIn.store.getState().status).toBe('authenticated');
    expect(sessionStore.getState().session).not.toBeNull();
  });

  it('bounds a preparation that never settles', async () => {
    vi.useFakeTimers();
    try {
      const { signIn } = prepared(() => new Promise<void>(() => undefined), 5000);
      const verifying = verified(signIn, owner);
      await vi.advanceTimersByTimeAsync(4999);
      expect(signIn.store.getState().status).toBe('verifying-otp');
      await vi.advanceTimersByTimeAsync(1);
      await verifying;
      expect(signIn.store.getState().status).toBe('authenticated');
    } finally {
      vi.useRealTimers();
    }
  });

  it('prepares the first screen of a hotel sign-in that named no role', async () => {
    const prepare = vi.fn(() => Promise.resolve());
    const { signIn } = prepared(prepare);
    await verified(signIn, { email: 'hotel@example.test', password: 'password' });
    expect(prepare).toHaveBeenCalledWith({ type: undefined });
    expect(signIn.store.getState().status).toBe('authenticated');
  });

  it('yields to a sign-out made while the first screen loads', async () => {
    let finish!: () => void;
    const prepare = vi.fn(() => new Promise<void>((done) => (finish = done)));
    const { signIn, sessionStore } = prepared(prepare);
    const verifying = verified(signIn, owner);
    await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
    sessionStore.getState().clear();
    finish();
    await expect(verifying).rejects.toBeInstanceOf(SignInSupersededError);
    expect(signIn.store.getState()).toEqual({ status: 'idle', challengeId: null });
  });
});
