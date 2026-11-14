import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const api = vi.hoisted(() => ({
  create: vi.fn(),
  current: vi.fn(),
  all: vi.fn(),
  update: vi.fn(),
  open: vi.fn(),
  close: vi.fn(),
}));
vi.mock('wxt/browser', () => ({
  browser: {
    runtime: { getURL: (path: string) => `chrome-extension://test${path}` },
    windows: { create: api.create, getCurrent: api.current, getAll: api.all, update: api.update },
    sidePanel: { open: api.open, close: api.close },
  },
}));
import { completeDisplayTransition, getDisplayMode, setDisplayMode } from './display-mode';
const surface = (search = '') => {
  const close = vi.fn();
  vi.stubGlobal('window', { location: { search }, close });
  return close;
};
beforeEach(() => {
  surface();
  api.current.mockResolvedValue({ id: 7 });
  api.all.mockResolvedValue([]);
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('opens an independent extension popup and keeps sidebar until destination is ready', async () => {
  await setDisplayMode('float');
  expect(api.create).toHaveBeenCalledWith({
    url: 'chrome-extension://test/sidepanel.html?display=float&sourceWindowId=7',
    type: 'popup',
    width: 420,
    height: 848,
    focused: true,
  });
  expect(api.close).not.toHaveBeenCalled();
  surface('?display=float&sourceWindowId=7');
  expect(getDisplayMode()).toBe('float');
  await completeDisplayTransition();
  expect(api.close).toHaveBeenCalledExactlyOnceWith({ windowId: 7 });
});
it('preserves sidebar when creating a popup fails', async () => {
  api.create.mockRejectedValue(new Error('Window failed'));
  await expect(setDisplayMode('float')).rejects.toThrow('Window failed');
  expect(api.close).not.toHaveBeenCalled();
});
it('opens sidebar immediately from the gesture and only then closes Float', async () => {
  const close = surface('?display=float&sourceWindowId=7');
  let resolve!: () => void;
  api.open.mockReturnValue(
    new Promise<void>((done) => {
      resolve = done;
    }),
  );
  const transition = setDisplayMode('sidebar');
  expect(api.open).toHaveBeenCalledExactlyOnceWith({ windowId: 7 });
  expect(close).not.toHaveBeenCalled();
  resolve();
  await transition;
  expect(api.update).toHaveBeenCalledWith(7, { focused: true });
  expect(close).toHaveBeenCalledOnce();
});
it('keeps Float usable when the source browser window no longer exists', async () => {
  const close = surface('?display=float&sourceWindowId=7');
  api.open.mockRejectedValue(new Error('No window'));
  await expect(setDisplayMode('sidebar')).rejects.toThrow('No window');
  expect(close).not.toHaveBeenCalled();
});
it('does not close unrelated panels during normal sidebar startup', async () => {
  await completeDisplayTransition();
  expect(api.close).not.toHaveBeenCalled();
});
