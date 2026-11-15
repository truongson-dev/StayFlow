import { expect, it, vi } from 'vitest';
import { Linking } from 'react-native';
import { openConsolePage } from './console-page';

vi.mock('react-native', () => ({ Linking: { openURL: vi.fn() } }));

it('opens the configured Console plan page with the selected hotel', async () => {
  const url = 'https://console.test:14003/console/owner/subscriptions?accommodationId=hotel';
  await openConsolePage(url);
  expect(Linking.openURL).toHaveBeenCalledWith(url);
});

it('propagates platform open failures to the mutation error path', async () => {
  vi.mocked(Linking.openURL).mockRejectedValueOnce(new Error('Cannot open'));
  await expect(openConsolePage('https://console.test/owner/subscriptions')).rejects.toThrow('Cannot open');
});
