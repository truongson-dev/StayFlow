import { describe, expect, it, vi } from 'vitest';
import { createSessionStore } from '@repo/entities/session';
import { createHttpClient, createQueryClient } from '@repo/shared/api';
import { createAdoptGuestSession, GuestAdoptionSupersededError, GuestStayEndedError } from '../index';
const qrToken = `e30.${btoa(JSON.stringify({ sub: 'reservation', subject_type: 'GUEST', exp: 1893456000 })).replace(/=/g, '')}.c2ln`;
const credential = {
  accessToken: 'guest-secret',
  expiresAt: '2030-01-01T00:00:00Z',
  accommodationId: 'hotel',
  reservationId: 'reservation',
};
const identity = {
  type: 'GUEST',
  id: 'reservation',
  accommodationId: 'hotel',
  email: null,
  name: null,
  roleCodes: [],
  permissionCodes: [],
  accommodationName: 'Khách sạn Demo',
  roomCode: '304',
};
const human = {
  status: 'AUTHENTICATED' as const,
  accessToken: 'human',
  refreshToken: 'refresh',
  expiresAt: credential.expiresAt,
  serverTime: '2029-12-31T23:45:00Z',
  tokenType: 'Bearer',
};
function setup(fetcher: typeof fetch) {
  const sessionStore = createSessionStore();
  const queryClient = createQueryClient();
  const client = createHttpClient({
    baseUrl: 'https://example.invalid',
    fetcher,
    getHeaders: () => ({ Authorization: 'Bearer stale' }),
  });
  return {
    sessionStore,
    queryClient,
    guest: createAdoptGuestSession({ client, sessionStore, queryClient }),
  };
}
describe('isolated guest credential adoption', () => {
  it('verifies the supplied bearer and scope before establishing an access-only session; leave is local', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(identity)));
    const { guest, sessionStore, queryClient } = setup(fetcher);
    await guest.adopt(credential);
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe('Bearer guest-secret');
    expect(sessionStore.getState().credentialKind).toBe('guest');
    expect(sessionStore.getState().session?.refreshToken).toBeNull();
    expect(sessionStore.getState().rotate(sessionStore.getState().revision, human)).toBe(false);
    queryClient.setQueryData(['private'], true);
    await guest.leave();
    expect(sessionStore.getState().session).toBeNull();
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it.each([{ type: 'STAFF' }, { accommodationId: 'other' }, { id: 'other' }])(
    'rejects mismatched identity %j',
    async (difference) => {
      const { guest, sessionStore } = setup(
        vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ ...identity, ...difference }))),
      );
      await expect(guest.adopt(credential)).rejects.toThrow('does not match');
      expect(sessionStore.getState().session).toBeNull();
    },
  );
  it('will not overwrite or clear a staff runtime', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const { guest, sessionStore } = setup(fetcher);
    sessionStore.getState().establish(human);
    await expect(guest.adopt(credential)).rejects.toThrow('isolated');
    await expect(guest.leave()).rejects.toThrow('isolated');
    expect(sessionStore.getState().session).toEqual(human);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('lets the backend decide on a credential past its planned check-out: a guest still in house keeps access', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(identity)));
    const { guest, sessionStore } = setup(fetcher);
    await guest.adopt({ ...credential, expiresAt: '2020-01-01T00:00:00Z' });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(sessionStore.getState().session?.expiresAt).toBe('2020-01-01T00:00:00Z');
  });
  it('tells an ended stay apart from any other refused credential', async () => {
    const refused = (code: string) =>
      vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ code, message: 'Refused' }), { status: 401 }));
    const ended = setup(refused('AUTHENTICATION_STAY_ENDED'));
    await expect(ended.guest.adopt(credential)).rejects.toBeInstanceOf(GuestStayEndedError);
    expect(ended.sessionStore.getState().session).toBeNull();
    const invalid = setup(refused('AUTHENTICATION_FAILED'));
    const failure = await invalid.guest.adopt(credential).catch((cause: unknown) => cause);
    expect(failure).not.toBeInstanceOf(GuestStayEndedError);
    expect(invalid.sessionStore.getState().session).toBeNull();
  });
  it('late /me cannot restore a locally left guest session', async () => {
    let resolve!: (value: Response) => void;
    const fetcher = vi.fn<typeof fetch>(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { guest, sessionStore } = setup(fetcher);
    const pending = guest.adopt(credential);
    const rejected = expect(pending).rejects.toBeInstanceOf(GuestAdoptionSupersededError);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await guest.leave();
    resolve(new Response(JSON.stringify(identity)));
    await rejected;
    expect(sessionStore.getState().session).toBeNull();
  });
  it('verifies the JWT at the configured API and derives the tenant from /me', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(identity));
    const { guest, sessionStore } = setup(fetcher);
    const verified = await guest.adoptQr(`https://scanned.example/#access_token=${qrToken}`);
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://example.invalid/api/authentication/me');
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe(`Bearer ${qrToken}`);
    expect(fetcher.mock.calls[0]?.[1]?.cache).toBe('no-store');
    expect(verified.accommodationId).toBe('hotel');
    expect(sessionStore.getState().credentialKind).toBe('guest');
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it('a delayed QR verification cannot establish a session after leave', async () => {
    let finish!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { guest, sessionStore } = setup(fetcher);
    const pending = guest.adoptQr(`#access_token=${qrToken}`);
    const rejected = expect(pending).rejects.toBeInstanceOf(GuestAdoptionSupersededError);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await guest.leave();
    finish(Response.json(identity));
    await rejected;
    expect(sessionStore.getState().session).toBeNull();
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it.each(['#q=short', '#access_token=old', '#q=abcdefghijklmnopqrstuv&q=abcdefghijklmnopqrstuv'])(
    'rejects malformed or legacy QR %s before HTTP',
    async (input) => {
      const fetcher = vi.fn<typeof fetch>();
      const { guest } = setup(fetcher);
      await expect(guest.adoptQr(input)).rejects.toThrow('Invalid guest QR');
      expect(fetcher).not.toHaveBeenCalled();
    },
  );
});
