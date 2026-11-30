import { afterEach, expect, it, vi } from 'vitest';
import { coordinateGuestCookieOperation } from './guest-cookie-coordinator';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
afterEach(() => vi.unstubAllGlobals());

it('serializes operations for the same origin across separate runtime callers and URL paths', async () => {
  vi.stubGlobal('navigator', {});
  const firstResponse = deferred();
  const events: string[] = [];
  const first = coordinateGuestCookieOperation('https://fifo.example/path-a', async () => {
    events.push('first-request');
    await firstResponse.promise;
    events.push('first-cookie');
    return 'first';
  });
  const second = coordinateGuestCookieOperation('https://fifo.example/path-b', async () => {
    events.push('second-cookie');
    return 'second';
  });
  await Promise.resolve();
  await Promise.resolve();
  expect(events).toEqual(['first-request']);
  firstResponse.resolve();
  await expect(first).resolves.toBe('first');
  await expect(second).resolves.toBe('second');
  expect(events).toEqual(['first-request', 'first-cookie', 'second-cookie']);
});

it('continues the queue after a failed operation instead of blocking future restore/logout', async () => {
  vi.stubGlobal('navigator', {});
  const failure = new Error('network failed');
  const first = coordinateGuestCookieOperation('https://recovery.example', async () => {
    throw failure;
  });
  const second = coordinateGuestCookieOperation('https://recovery.example', async () => 'restored');
  await expect(first).rejects.toBe(failure);
  await expect(second).resolves.toBe('restored');
  await expect(coordinateGuestCookieOperation('https://recovery.example', async () => 'logout')).resolves.toBe(
    'logout',
  );
});

it('does not block an unrelated origin while a cookie response is pending', async () => {
  vi.stubGlobal('navigator', {});
  const pending = deferred();
  const first = coordinateGuestCookieOperation('https://origin-a.example', () => pending.promise);
  await expect(coordinateGuestCookieOperation('https://origin-b.example', async () => 'independent')).resolves.toBe(
    'independent',
  );
  pending.resolve();
  await first;
});

it('holds the same-origin navigator lock until the full operation settles', async () => {
  const body = deferred();
  const events: string[] = [];
  const request = vi.fn(async (name: string, run: () => Promise<unknown>) => {
    events.push(`acquire:${name}`);
    const result = await run();
    events.push(`release:${name}`);
    return result;
  });
  vi.stubGlobal('navigator', { locks: { request } });
  const result = coordinateGuestCookieOperation('https://locked.example', async () => {
    events.push('headers');
    await body.promise;
    events.push('body');
    return 'identity';
  });
  await Promise.resolve();
  await Promise.resolve();
  expect(events).toEqual(['acquire:stayflow:guest-device-session', 'headers']);
  body.resolve();
  await expect(result).resolves.toBe('identity');
  expect(events).toEqual([
    'acquire:stayflow:guest-device-session',
    'headers',
    'body',
    'release:stayflow:guest-device-session',
  ]);
  expect(request).toHaveBeenCalledOnce();
});
