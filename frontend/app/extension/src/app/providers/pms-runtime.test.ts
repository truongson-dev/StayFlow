import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createAppRuntime } from './runtime';
import { createPmsRuntime } from './pms-runtime';
// PMS behavior uses an injected runtime; the app build environment is covered by config tests.
vi.mock('../config', () => ({ accommodationConfig: { id: '', name: 'StayFlow' } }));
const worker = vi.hoisted(() => ({
  send: vi.fn(),
  permission: vi.fn(),
  activeTabs: vi.fn(),
  listeners: new Set<(message: unknown) => void>(),
}));
vi.mock('wxt/browser', () => ({
  browser: {
    permissions: { request: worker.permission },
    tabs: { query: worker.activeTabs },
    runtime: {
      sendMessage: worker.send,
      onMessage: {
        addListener: (fn: (message: unknown) => void) => worker.listeners.add(fn),
        removeListener: (fn: (message: unknown) => void) => worker.listeners.delete(fn),
      },
    },
  },
}));
const runtimes: ReturnType<typeof createAppRuntime>[] = [];
function fixture(
  fetcher: typeof fetch = async () =>
    Response.json({
      type: 'STAFF',
      id: 'staff-a',
      accommodationId: 'hotel',
      email: null,
      name: 'Staff',
      roleCodes: [],
      permissionCodes: [],
      accommodationName: null,
      roomCode: null,
    }),
) {
  const runtime = createAppRuntime({ apiBaseUrl: 'https://api.test' }, { fetcher });
  runtimes.push(runtime);
  const control = createPmsRuntime(runtime);
  const establish = () =>
    runtime.sessionStore.getState().establish({
      serverTime: '2026-09-12T00:00:00Z',
      status: 'AUTHENTICATED',
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: '2030-01-01T00:00:00Z',
      tokenType: 'Bearer',
    });
  return { runtime, control, establish };
}
beforeEach(() => {
  worker.listeners.clear();
  worker.permission.mockReset().mockResolvedValue(true);
  worker.activeTabs.mockReset().mockResolvedValue([{ id: 9, url: 'https://pms.test/dashboard' }]);
  worker.send.mockReset().mockResolvedValue({
    ok: true,
    state: {
      activity: { kind: 'IDLE' },
      origin: null,
      active: null,
      source: null,
      waiting: false,
      syncedAt: null,
      foreignCurrency: false,
      running: false,
    },
  });
});
afterEach(() => {
  for (const runtime of runtimes.splice(0)) {
    runtime.resources.disposeWorkflows();
    runtime.queryClient.clear();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  }
});
it('keeps the worker session during initial restore and panel disposal, but clears it on logout', async () => {
  const { runtime, control, establish } = fixture();
  await runtime.resources.cleanup();
  expect(worker.send).not.toHaveBeenCalled();
  establish();
  await control.read();
  expect(worker.send).toHaveBeenCalledWith({
    type: 'PMS_SESSION',
    scope: JSON.stringify(['STAFF', 'staff-a', 'hotel']),
    accommodationId: 'hotel',
    token: 'access',
  });
  worker.send.mockClear();
  await runtime.resources.cleanup();
  expect(worker.send).toHaveBeenCalledWith({ type: 'PMS_SESSION', scope: null, token: null });
  worker.send.mockClear();
  runtime.resources.disposeWorkflows();
  await runtime.resources.cleanup();
  expect(worker.send).not.toHaveBeenCalled();
  expect(worker.listeners.size).toBe(0);
});
it('does not rebind a late identity response after session cleanup', async () => {
  let finish!: (response: Response) => void;
  const { runtime, establish } = fixture(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  establish();
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
  await runtime.resources.cleanup();
  worker.send.mockClear();
  finish(
    Response.json({
      type: 'STAFF',
      id: 'staff-a',
      accommodationId: 'hotel',
      email: null,
      name: 'Staff',
      roleCodes: [],
      permissionCodes: [],
      accommodationName: null,
      roomCode: null,
    }),
  );
  await vi.waitFor(() => expect(runtime.errors).toHaveLength(1));
  expect(worker.send).not.toHaveBeenCalled();
});
it('refuses an unsupported PMS address before asking for any permission', async () => {
  const { control, establish } = fixture();
  establish();
  await expect(control.openLogin('ftp://pms.test')).rejects.toMatchObject({
    detail: { key: 'Tên miền không hợp lệ: "{0}".' },
  });
  expect(worker.permission).not.toHaveBeenCalled();
  expect(worker.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'PMS_AGENT_OPEN_LOGIN' }));
});
it('asks for the PMS origin only, then opens its login page or connects to the tab offered', async () => {
  const { control, establish } = fixture();
  establish();
  await control.openLogin('https://pms.test/login');
  expect(worker.permission).toHaveBeenCalledWith({ origins: ['https://pms.test/*'] });
  expect(worker.send).toHaveBeenCalledWith({ type: 'PMS_AGENT_OPEN_LOGIN', url: 'https://pms.test/login' });

  worker.permission.mockClear();
  const tab = { id: 9, title: '', url: 'https://pms.test/dashboard' };
  await expect(control.candidate()).resolves.toEqual(tab);
  await control.connect(tab);
  expect(worker.permission).toHaveBeenCalledWith({ origins: ['https://pms.test/*'] });
  expect(worker.send).toHaveBeenCalledWith({ type: 'PMS_AGENT_CONNECT', tabId: 9 });
});
it('offers no tab that is not a web page', async () => {
  const { control } = fixture();
  worker.activeTabs.mockResolvedValue([{ id: 3, url: 'chrome://extensions/' }]);
  await expect(control.candidate()).resolves.toBeNull();
});
it('does not connect when the host permission is refused', async () => {
  const { control, establish } = fixture();
  establish();
  worker.permission.mockResolvedValue(false);
  await expect(control.connect({ id: 9, title: 'PMS', url: 'https://pms.test/' })).rejects.toMatchObject({
    detail: { key: 'Cần cho phép truy cập PMS để đồng bộ' },
  });
  expect(worker.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'PMS_AGENT_CONNECT' }));
});
