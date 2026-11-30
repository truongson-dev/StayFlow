import type * as ReactModule from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const startup = vi.hoisted(() => ({ launchComplete: false }));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useState: () => [startup.launchComplete, (value: boolean) => (startup.launchComplete = value)],
}));
vi.mock('expo-router', () => ({ Slot: 'Slot' }));
vi.mock('../providers', () => ({ AppProviders: 'AppProviders' }));
vi.mock('../config', () => ({ appConfig: { apiBaseUrl: 'https://example.invalid' } }));
vi.mock('./brand-launch', () => ({ BrandLaunch: 'BrandLaunch' }));
vi.mock('./mobile-app', () => ({ MobileApp: 'MobileApp' }));

import { RootLayout } from './root-layout';

beforeEach(() => {
  startup.launchComplete = false;
});

it('renders only the complete launch animation before mounting session providers', () => {
  const launch = RootLayout();

  expect(launch.type).toBe('BrandLaunch');
  expect(launch.props.onFinished).toBeTypeOf('function');
  expect(JSON.stringify(launch)).not.toContain('AppProviders');

  launch.props.onFinished();
  const authenticatedStartup = RootLayout();

  expect(authenticatedStartup.type).toBe('AppProviders');
  expect(JSON.stringify(authenticatedStartup)).not.toContain('BrandLaunch');
  expect(authenticatedStartup.props.children.type).toBe('MobileApp');
});
