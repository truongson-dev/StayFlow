import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('reads the Console independently from the API through App config', async () => {
  vi.stubEnv('EXPO_PUBLIC_API_BASE_URL', 'https://api.test:14001');
  vi.stubEnv('EXPO_PUBLIC_CONSOLE_URL', 'https://console.test:14003/custom');
  const { appConfig } = await import('./runtime');
  expect(appConfig.apiBaseUrl).toBe('https://api.test:14001');
  expect(appConfig.consoleUrl).toBe('https://console.test:14003/custom');
});

it.each([undefined, '', '   '])('fails without the Console setting (%s)', async (value) => {
  vi.stubEnv('EXPO_PUBLIC_API_BASE_URL', 'https://api.test:14001');
  vi.stubEnv('EXPO_PUBLIC_CONSOLE_URL', value);
  await expect(import('./runtime')).rejects.toThrow('EXPO_PUBLIC_CONSOLE_URL');
});
