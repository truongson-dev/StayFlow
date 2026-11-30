import { useLayoutEffect } from 'react';
import { Platform, StatusBar } from 'react-native';
import * as NavigationBar from 'expo-navigation-bar';
import * as SystemUI from 'expo-system-ui';
import type { AppearanceTheme } from '../../shared/platform';

type ThemeBackgrounds = Record<AppearanceTheme, { background: { val: string } }>;

/** The app's active theme, not the device setting, decides what shows behind and on the system bars. */
export function systemAppearance(theme: AppearanceTheme, themes: ThemeBackgrounds) {
  const dark = theme === 'dark';
  return {
    backgroundColor: themes[theme].background.val,
    barStyle: dark ? ('light-content' as const) : ('dark-content' as const),
    navigationButtons: dark ? ('light' as const) : ('dark' as const),
  };
}

/**
 * The native root background fills the safe-area strips under the status and navigation bars. The app is edge-to-edge,
 * so the navigation bar has no colour of its own (expo-navigation-bar ignores it there) and shows that root background;
 * only its button style is settable. All three updates run in the layout effect, in the same commit that repaints the
 * theme. A declarative `StatusBar` would defer its update with `setImmediate` and leave the old icons for one frame.
 */
export function SystemAppearance({
  theme,
  themes,
  onError,
}: {
  theme: AppearanceTheme;
  themes: ThemeBackgrounds;
  onError: (error: unknown) => void;
}) {
  const { backgroundColor, barStyle, navigationButtons } = systemAppearance(theme, themes);
  useLayoutEffect(() => {
    StatusBar.setBarStyle(barStyle);
    const updates = [SystemUI.setBackgroundColorAsync(backgroundColor)];
    if (Platform.OS === 'android') updates.push(NavigationBar.setButtonStyleAsync(navigationButtons));
    void Promise.all(updates).catch(onError);
  }, [backgroundColor, barStyle, navigationButtons, onError]);
  return null;
}
