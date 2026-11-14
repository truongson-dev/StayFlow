import { createAppConfig } from '@repo/shared/config';

const consoleUrl = import.meta.env.WXT_CONSOLE_URL;
if (!consoleUrl?.trim()) throw new Error('Set WXT_CONSOLE_URL before starting or building the app');
export const appConfig = {
  ...createAppConfig({ apiBaseUrl: import.meta.env.WXT_API_BASE_URL ?? 'https://example.invalid' }),
  consoleUrl: consoleUrl.trim(),
};

export const accommodationConfig = {
  id: import.meta.env.WXT_ACCOMMODATION_ID ?? '',
  name: import.meta.env.WXT_ACCOMMODATION_NAME ?? 'StayFlow',
};
