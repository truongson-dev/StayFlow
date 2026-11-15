import { createAppConfig } from '@repo/shared/config';

const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
if (!apiBaseUrl?.trim())
  throw new Error('Set EXPO_PUBLIC_API_BASE_URL in frontend/app/mobile/.env before starting or building the app');
const consoleUrl = process.env.EXPO_PUBLIC_CONSOLE_URL;
if (!consoleUrl?.trim())
  throw new Error('Set EXPO_PUBLIC_CONSOLE_URL in frontend/app/mobile/.env before starting or building the app');
export const appConfig = { ...createAppConfig({ apiBaseUrl: apiBaseUrl.trim() }), consoleUrl: consoleUrl.trim() };

export const accommodationConfig = {
  id: process.env.EXPO_PUBLIC_ACCOMMODATION_ID ?? '',
  name: process.env.EXPO_PUBLIC_ACCOMMODATION_NAME ?? 'Khách sạn',
};
