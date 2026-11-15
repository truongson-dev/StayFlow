import { createContext, useContext } from 'react';
import {
  createMobileUIConfig,
  UIProvider as SharedProvider,
  applicationColors as sharedColors,
  useApplicationColor as sharedColor,
  type UIProviderProps,
  type UIConfig,
} from '@di/ui';

// Keep the shared mobile font configuration intact; these colors belong only to mobile screens.
export { createMobileUIConfig } from '@di/ui';
export const mobileSettingsSurface = '#F9F8FE';
export const applicationColors = {
  ...sharedColors,
  mobileSettingsSurface,
  mobileVoiceButton: sharedColors.mobileActionLink,
};

const config = createMobileUIConfig();
const Appearance = createContext<'light' | 'dark'>('light');
const Palette = createContext<UIConfig['themes']['light']>(config.themes.light);
export function UIProvider({ children, theme = 'light', config: provided = config, ...props }: UIProviderProps) {
  return (
    <SharedProvider theme={theme} config={provided} {...props}>
      <Appearance.Provider value={theme}>
        <Palette.Provider value={provided.themes[theme]}>{children}</Palette.Provider>
      </Appearance.Provider>
    </SharedProvider>
  );
}
export const useMobilePalette = () => useContext(Palette);
export function useApplicationColor(role: keyof typeof applicationColors): string {
  const theme = useContext(Appearance);
  const sharedRole =
    role === 'mobileSettingsSurface'
      ? 'surfaceWhiteThemed'
      : role === 'mobileVoiceButton'
        ? theme === 'dark'
          ? 'mobileIconSurface'
          : 'mobileActionLink'
        : role;
  const color = sharedColor(sharedRole);
  return role === 'mobileSettingsSurface' && theme === 'light' ? mobileSettingsSurface : color;
}
