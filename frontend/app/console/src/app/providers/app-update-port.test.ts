import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createConsoleUpdatePort } from './app-update-port';
let storage: Map<string, string>;
const fetcher = vi.fn();
const reload = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  storage = new Map();
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { visibilityState: 'visible' });
  vi.stubGlobal('window', { location: { reload } });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());
it('shares recent checks between tabs for the same deployed build and recognizes rollback', async () => {
  fetcher.mockResolvedValue(Response.json({ build: 'old-deployed-build' }));
  const first = createConsoleUpdatePort(
    'current',
    '/console',
    () => false,
    () => true,
  );
  expect((await first.check(new AbortController().signal))?.id).toBe('old-deployed-build');
  expect(
    (
      await createConsoleUpdatePort(
        'current',
        '/console',
        () => false,
        () => true,
      ).check(new AbortController().signal)
    )?.id,
  ).toBe('old-deployed-build');
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls[0]?.[0]).toBe('/console/client-release');
});
it('checks fresh server state before reload and does not reload a withdrawn or changed release', async () => {
  const port = createConsoleUpdatePort(
    'current',
    '',
    () => false,
    () => true,
  );
  fetcher.mockResolvedValueOnce(Response.json({ build: 'current' }));
  expect(await port.apply({ id: 'next', action: 'reload' })).toBe('cancelled');
  fetcher.mockResolvedValueOnce(Response.json({ build: 'other' }));
  expect(await port.apply({ id: 'next', action: 'reload' })).toBe('cancelled');
  expect(reload).not.toHaveBeenCalled();
  fetcher.mockResolvedValueOnce(Response.json({ build: 'next' }));
  expect(await port.apply({ id: 'next', action: 'reload' })).toBe('started');
  expect(reload).toHaveBeenCalledOnce();
});
it('refuses malformed responses and never navigates to supplied URLs', async () => {
  fetcher.mockResolvedValue(Response.json({ build: 'https://untrusted.test' }));
  await expect(
    createConsoleUpdatePort(
      'current',
      '',
      () => false,
      () => true,
    ).check(new AbortController().signal),
  ).rejects.toThrow();
  expect(reload).not.toHaveBeenCalled();
});
it('never reloads during writes or after a dismissed confirmation', async () => {
  expect(
    await createConsoleUpdatePort(
      'current',
      '',
      () => true,
      () => true,
    ).apply({ id: 'next', action: 'reload' }),
  ).toBe('busy');
  expect(
    await createConsoleUpdatePort(
      'current',
      '',
      () => false,
      () => false,
    ).apply({ id: 'next', action: 'reload' }),
  ).toBe('cancelled');
  expect(fetcher).not.toHaveBeenCalled();
});

it('rechecks writes that begin while release metadata is being refreshed', async () => {
  let busy = false;
  const port = createConsoleUpdatePort(
    'current',
    '',
    () => busy,
    () => true,
  );
  fetcher.mockImplementationOnce(async () => {
    busy = true;
    return Response.json({ build: 'next' });
  });
  expect(await port.apply({ id: 'next', action: 'reload' })).toBe('busy');
  expect(reload).not.toHaveBeenCalled();
});
