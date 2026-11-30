import { beforeEach, expect, it, vi } from 'vitest';
import { focusBrowserTab, queryActiveTab } from './tabs';

const api = vi.hoisted(() => ({ query: vi.fn(), updateTab: vi.fn(), updateWindow: vi.fn() }));
vi.mock('wxt/browser', () => ({
  browser: {
    tabs: { query: api.query, get: async () => ({ id: 42, windowId: 7 }), update: api.updateTab },
    windows: { update: api.updateWindow },
  },
}));
beforeEach(() => vi.clearAllMocks());

it('focuses the exact source tab and its containing window', async () => {
  await focusBrowserTab(42);
  expect(api.updateTab).toHaveBeenCalledWith(42, { active: true });
  expect(api.updateWindow).toHaveBeenCalledWith(7, { focused: true });
});
it('reads the active tab of the last-focused window first, then of the current window', async () => {
  api.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 5, url: 'https://pms.test/' }]);
  await expect(queryActiveTab()).resolves.toEqual({ id: 5, url: 'https://pms.test/' });
  expect(api.query).toHaveBeenNthCalledWith(1, { active: true, lastFocusedWindow: true });
  expect(api.query).toHaveBeenNthCalledWith(2, { active: true, currentWindow: true });
});
it('answers nothing when no tab is active', async () => {
  api.query.mockResolvedValue([]);
  await expect(queryActiveTab()).resolves.toBeUndefined();
});
