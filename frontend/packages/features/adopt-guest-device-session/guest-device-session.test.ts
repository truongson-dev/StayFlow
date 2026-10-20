import { describe, expect, it, vi } from 'vitest';
import { createGuestDeviceSessionStore, type Identity } from '@repo/entities/session';
import { ApiRequestError, createHttpClient, createQueryClient } from '@repo/shared/api';
import { createGuestDeviceSession, GuestDeviceAdoptionSupersededError, GuestDeviceStayEndedError } from './index';

const identity: Identity = {
  type: 'GUEST',
  id: 'reservation',
  accommodationId: 'hotel',
  email: null,
  name: null,
  roleCodes: [],
  permissionCodes: [],
  accommodationName: 'Demo hotel',
  roomCode: '304',
};
const candidate = { accessToken: 'synthetic-qr', reservationId: identity.id, accommodationId: 'hotel' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function queue() {
  let tail = Promise.resolve();
  return <T>(run: () => Promise<T>): Promise<T> => {
    const next = tail.then(run);
    tail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };
}

function setup(fetcher: typeof fetch, coordinate = queue()) {
  const sessionStore = createGuestDeviceSessionStore();
  const queryClient = createQueryClient();
  const client = createHttpClient({
    baseUrl: 'https://fixture.invalid',
    fetcher,
    getHeaders: () => ({ Authorization: 'Bearer inherited-human' }),
  });
  return {
    sessionStore,
    queryClient,
    guest: createGuestDeviceSession({ client, sessionStore, queryClient, coordinate }),
  };
}

describe('guest cookie session lifecycle', () => {
  it('exchanges an explicit QR, keeps only validated identity, and uses marker cookies without inherited bearer on restore/delete', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(identity))
      .mockResolvedValueOnce(Response.json(identity))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { guest, sessionStore, queryClient } = setup(fetcher);
    await expect(guest.adopt(candidate)).resolves.toEqual(identity);
    expect(sessionStore.getState().session).toEqual({ identity });
    expect(JSON.stringify(sessionStore.getState())).not.toContain(candidate.accessToken);
    expect(sessionStore.getState().session).not.toHaveProperty('accessToken');
    const scope = sessionStore.getState().scopeId;
    queryClient.setQueryData(['stay'], 'retained');
    await guest.restore();
    expect(sessionStore.getState().scopeId).toBe(scope);
    expect(queryClient.getQueryData(['stay'])).toBe('retained');
    await guest.leave();
    expect(sessionStore.getState().session).toBeNull();
    expect(queryClient.getQueryData(['stay'])).toBeUndefined();
    const requests = fetcher.mock.calls.map(([, init]) => init);
    expect(requests.map((init) => init?.method ?? 'GET')).toEqual(['POST', 'GET', 'DELETE']);
    expect(requests.map((init) => new Headers(init?.headers).get('Authorization'))).toEqual([
      'Bearer synthetic-qr',
      null,
      null,
    ]);
    for (const request of requests) {
      expect(request?.credentials).toBe('same-origin');
      expect(request?.cache).toBe('no-store');
      expect(new Headers(request?.headers).get('X-StayFlow-Guest')).toBe('1');
      expect(request?.signal).toBeUndefined();
    }
  });

  it('dedupes concurrent restores but revalidates an active session on the next call', async () => {
    const response = deferred<Response>();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(response.promise)
      .mockResolvedValueOnce(Response.json(identity));
    const { guest, sessionStore } = setup(fetcher);
    const first = guest.restore();
    expect(sessionStore.getState().restoreStatus).toBe('pending');
    expect(guest.restore()).toBe(first);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    response.resolve(Response.json(identity));
    await first;
    await guest.restore();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(sessionStore.getState().restoreStatus).toBe('ready');
  });

  it('a latest QR supersedes an in-flight restore while the queue waits for its response', async () => {
    const response = deferred<Response>();
    const nextIdentity = { ...identity, id: 'next' };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(response.promise)
      .mockResolvedValueOnce(Response.json(nextIdentity));
    const { guest, sessionStore } = setup(fetcher);
    const read = guest.restore();
    const rejected = expect(read).rejects.toBeInstanceOf(GuestDeviceAdoptionSupersededError);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    const adopt = guest.adopt({ ...candidate, reservationId: 'next' });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(guest.restore()).toBe(adopt);
    response.resolve(Response.json(identity));
    await rejected;
    await adopt;
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(sessionStore.getState().session?.identity.id).toBe('next');
  });

  it('skips stale queued operations before HTTP and lets a later QR replace the first settled cookie', async () => {
    const gate = deferred<void>();
    const coordinate = queue();
    void coordinate(() => gate.promise);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ ...identity, id: 'latest' }));
    const { guest, sessionStore } = setup(fetcher, coordinate);
    const stale = guest.adopt(candidate);
    const rejected = expect(stale).rejects.toBeInstanceOf(GuestDeviceAdoptionSupersededError);
    const latest = guest.adopt({ ...candidate, accessToken: 'latest-qr', reservationId: 'latest' });
    gate.resolve();
    await rejected;
    await latest;
    expect(fetcher).toHaveBeenCalledOnce();
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe('Bearer latest-qr');
    expect(sessionStore.getState().session?.identity.id).toBe('latest');
  });

  it('dispose never aborts or revokes an in-flight exchange; a new runtime waits for its cookie before restoring', async () => {
    const response = deferred<Response>();
    const coordinate = queue();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(response.promise)
      .mockResolvedValueOnce(Response.json(identity));
    const old = setup(fetcher, coordinate);
    const adoption = old.guest.adopt(candidate);
    const rejected = expect(adoption).rejects.toBeInstanceOf(GuestDeviceAdoptionSupersededError);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    old.guest.dispose();
    const next = setup(fetcher, coordinate);
    const restored = next.guest.restore();
    expect(fetcher).toHaveBeenCalledOnce();
    response.resolve(Response.json(identity));
    await rejected;
    await restored;
    expect(old.sessionStore.getState().session).toBeNull();
    expect(next.sessionStore.getState().session?.identity).toEqual(identity);
    expect(fetcher.mock.calls.map(([, init]) => init?.method ?? 'GET')).toEqual(['POST', 'GET']);
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBeUndefined();
  });

  it.each(['network', 'server'])(
    'preserves an active session/cache after a %s restore failure and allows retry',
    async (kind) => {
      const fetcher = vi.fn<typeof fetch>();
      if (kind === 'network') fetcher.mockRejectedValueOnce(new Error('offline'));
      else fetcher.mockResolvedValueOnce(Response.json({ message: 'Unavailable' }, { status: 503 }));
      fetcher.mockResolvedValueOnce(Response.json(identity));
      const { guest, sessionStore, queryClient } = setup(fetcher);
      sessionStore.getState().establish(identity);
      queryClient.setQueryData(['private'], true);
      await expect(guest.restore()).rejects.toBeInstanceOf(ApiRequestError);
      expect(sessionStore.getState().session?.identity).toEqual(identity);
      expect(sessionStore.getState().restoreStatus).toBe('failed');
      expect(sessionStore.getState().restoreError).toBeInstanceOf(ApiRequestError);
      expect(queryClient.getQueryData(['private'])).toBe(true);
      await guest.restore();
      expect(sessionStore.getState().restoreStatus).toBe('ready');
      expect(sessionStore.getState().restoreError).toBeNull();
    },
  );

  it.each([undefined, 'AUTHENTICATION_STAY_ENDED'])(
    'clears an invalid cookie scope; ended stays have a distinct failure (%s)',
    async (code) => {
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(Response.json({ code, message: 'Refused' }, { status: 401 }));
      const { guest, sessionStore, queryClient } = setup(fetcher);
      sessionStore.getState().establish(identity);
      queryClient.setQueryData(['private'], true);
      if (code) await expect(guest.restore()).rejects.toBeInstanceOf(GuestDeviceStayEndedError);
      else await expect(guest.restore()).resolves.toBeNull();
      expect(sessionStore.getState().session).toBeNull();
      expect(sessionStore.getState().restoreStatus).toBe('ready');
      expect(queryClient.getQueryData(['private'])).toBeUndefined();
    },
  );

  it('preserves session/cache on failed logout; successful retry clears them once the server settles', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { guest, sessionStore, queryClient } = setup(fetcher);
    sessionStore.getState().establish(identity);
    queryClient.setQueryData(['private'], true);
    await expect(guest.leave()).rejects.toBeInstanceOf(ApiRequestError);
    expect(sessionStore.getState().session?.identity).toEqual(identity);
    expect(queryClient.getQueryData(['private'])).toBe(true);
    await guest.leave();
    expect(sessionStore.getState().session).toBeNull();
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
  });

  it('reset and dispose clear only local state/cache without any HTTP', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const { guest, sessionStore, queryClient } = setup(fetcher);
    sessionStore.getState().establish(identity);
    queryClient.setQueryData(['private'], true);
    guest.reset();
    expect(sessionStore.getState().session).toBeNull();
    await vi.waitFor(() => expect(queryClient.getQueryData(['private'])).toBeUndefined());
    guest.dispose();
    await expect(guest.restore()).rejects.toBeInstanceOf(GuestDeviceAdoptionSupersededError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([{ type: 'STAFF' }, { accommodationId: null }, { accommodationId: 'other' }, { id: 'other' }])(
    'never establishes a mismatched successful exchange %j',
    async (difference) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ ...identity, ...difference }));
      const { guest, sessionStore, queryClient } = setup(fetcher);
      sessionStore.getState().establish(identity);
      queryClient.setQueryData(['private'], true);
      await expect(guest.adopt(candidate)).rejects.toThrow('Guest identity');
      expect(sessionStore.getState().session).toBeNull();
      expect(queryClient.getQueryData(['private'])).toBeUndefined();
    },
  );

  it('rejects malformed QR candidates without HTTP and refuses human identities in the dedicated store', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const { guest, sessionStore } = setup(fetcher);
    await expect(guest.adopt({ ...candidate, accessToken: '' })).rejects.toThrow();
    expect(() => sessionStore.getState().establish({ ...identity, type: 'OWNER' })).toThrow('guest reservation');
    expect(sessionStore.getState().session).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('a reset during asynchronous query cancellation prevents adoption and protects a later scope cache', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(identity));
    const { guest, sessionStore, queryClient } = setup(fetcher);
    const cancellation = deferred<void>();
    vi.spyOn(queryClient, 'cancelQueries').mockReturnValue(cancellation.promise);
    const adoption = guest.adopt(candidate);
    const rejected = expect(adoption).rejects.toBeInstanceOf(GuestDeviceAdoptionSupersededError);
    await vi.waitFor(() => expect(queryClient.cancelQueries).toHaveBeenCalledOnce());
    guest.reset();
    sessionStore.getState().establish({ ...identity, id: 'later' });
    queryClient.setQueryData(['later-private'], true);
    cancellation.resolve();
    await rejected;
    expect(sessionStore.getState().session?.identity.id).toBe('later');
    expect(queryClient.getQueryData(['later-private'])).toBe(true);
  });

  it('failed revoke cannot invalidate a newer QR queued behind it', async () => {
    const response = deferred<Response>();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(response.promise)
      .mockResolvedValueOnce(Response.json({ ...identity, id: 'later' }));
    const { guest, sessionStore } = setup(fetcher);
    sessionStore.getState().establish(identity);
    const leave = guest.leave();
    const rejected = expect(leave).rejects.toBeInstanceOf(GuestDeviceAdoptionSupersededError);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    const adoption = guest.adopt({ ...candidate, reservationId: 'later' });
    response.resolve(Response.json({ message: 'Unavailable' }, { status: 503 }));
    await rejected;
    await adoption;
    expect(sessionStore.getState().session?.identity.id).toBe('later');
    expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['DELETE', 'POST']);
  });

  it('failed QR exchange preserves the prior cookie identity and clears a superseded pending-restore status', async () => {
    const response = deferred<Response>();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(response.promise)
      .mockResolvedValueOnce(Response.json({ code: 'AUTHENTICATION_STAY_ENDED', message: 'Ended' }, { status: 401 }));
    const { guest, sessionStore, queryClient } = setup(fetcher);
    sessionStore.getState().establish(identity);
    queryClient.setQueryData(['private'], true);
    const restore = guest.restore();
    const stale = expect(restore).rejects.toBeInstanceOf(GuestDeviceAdoptionSupersededError);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    const adopt = guest.adopt({ ...candidate, reservationId: 'ended' });
    const ended = expect(adopt).rejects.toBeInstanceOf(GuestDeviceStayEndedError);
    response.resolve(Response.json(identity));
    await stale;
    await ended;
    expect(sessionStore.getState().session?.identity).toEqual(identity);
    expect(sessionStore.getState().restoreStatus).toBe('ready');
    expect(queryClient.getQueryData(['private'])).toBe(true);
  });
});
