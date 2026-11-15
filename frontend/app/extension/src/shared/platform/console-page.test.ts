import { expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { openConsolePage } from './console-page';

vi.mock('wxt/browser', () => ({ browser: { tabs: { create: vi.fn() } } }));

it('opens the configured Console plan page with the selected hotel', async () => {
  const url = 'https://console.test:14003/console/owner/subscriptions?accommodationId=hotel';
  await openConsolePage(url);
  expect(browser.tabs.create).toHaveBeenCalledWith({ url });
});

it('propagates platform open failures to the mutation error path', async () => {
  vi.mocked(browser.tabs.create).mockRejectedValueOnce(new Error('Cannot open'));
  await expect(openConsolePage('https://console.test/owner/subscriptions')).rejects.toThrow('Cannot open');
});
