import type * as ReactModule from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  effect: undefined as (() => void) | undefined,
  platform: { OS: 'android' },
  setBarStyle: vi.fn<(style: string) => void>(),
  setBackgroundColorAsync: vi.fn<(color: string) => Promise<void>>(async () => undefined),
  setButtonStyleAsync: vi.fn<(style: string) => Promise<void>>(async () => undefined),
  setBackgroundColorOfNavigationBar: vi.fn<(color: string) => Promise<void>>(async () => undefined),
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useLayoutEffect: (effect: () => void) => {
    native.effect = effect;
  },
}));
vi.mock('react-native', () => ({ Platform: native.platform, StatusBar: { setBarStyle: native.setBarStyle } }));
vi.mock('expo-system-ui', () => ({ setBackgroundColorAsync: native.setBackgroundColorAsync }));
vi.mock('expo-navigation-bar', () => ({
  setButtonStyleAsync: native.setButtonStyleAsync,
  setBackgroundColorAsync: native.setBackgroundColorOfNavigationBar,
}));
import { SystemAppearance, systemAppearance } from './system-appearance';

const themes = { light: { background: { val: 'light-background' } }, dark: { background: { val: 'dark-background' } } };

function apply(theme: 'light' | 'dark', onError = vi.fn()) {
  const rendered = SystemAppearance({ theme, themes, onError });
  native.effect?.();
  return { rendered, onError };
}

beforeEach(() => {
  vi.clearAllMocks();
  native.platform.OS = 'android';
  native.effect = undefined;
});

it('follows the app theme for the native root background, the status bar icons and the navigation buttons', () => {
  expect(systemAppearance('light', themes)).toEqual({
    backgroundColor: 'light-background',
    barStyle: 'dark-content',
    navigationButtons: 'dark',
  });
  expect(systemAppearance('dark', themes)).toEqual({
    backgroundColor: 'dark-background',
    barStyle: 'light-content',
    navigationButtons: 'light',
  });
});

it('applies every system bar in the commit that repaints the theme, without a deferred StatusBar element', () => {
  const { rendered } = apply('dark');
  expect(rendered).toBeNull();
  expect(native.setBarStyle).toHaveBeenCalledWith('light-content');
  expect(native.setBackgroundColorAsync).toHaveBeenCalledWith('dark-background');
  expect(native.setButtonStyleAsync).toHaveBeenCalledWith('light');
});

it('switches the navigation buttons back to dark on the light theme', () => {
  apply('light');
  expect(native.setButtonStyleAsync).toHaveBeenCalledWith('dark');
});

it('never sets the navigation bar colour, which edge-to-edge ignores, and leaves iOS without a navigation bar', () => {
  apply('dark');
  expect(native.setBackgroundColorOfNavigationBar).not.toHaveBeenCalled();
  vi.clearAllMocks();
  native.platform.OS = 'ios';
  apply('dark');
  expect(native.setButtonStyleAsync).not.toHaveBeenCalled();
  expect(native.setBarStyle).toHaveBeenCalledWith('light-content');
});

it.each([
  ['root background', native.setBackgroundColorAsync],
  ['navigation buttons', native.setButtonStyleAsync],
])('reports a failed %s update', async (_name, update) => {
  const failure = new Error('activity gone');
  update.mockRejectedValueOnce(failure);
  const { onError } = apply('dark');
  await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(failure));
});
