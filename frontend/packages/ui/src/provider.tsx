import { DEFAULT_ICON_STROKE_WIDTH, IconStrokeContext } from './icon-style';
import { AppToasts, type ToastPlacement } from './components/toast';
import type { PropsWithChildren } from 'react';
import { TamaguiProvider } from 'tamagui';

import { uiConfig, type UIConfig, type UITheme } from './config';
import { OnboardingProvider } from './components/onboarding-context';
import { CursorStyle } from './cursor-style';
import { FocusModality } from './focus-modality';
import { FontLoader } from './font-loader';
import { ScrollbarStyle } from './scrollbar-style';

export type UIProviderProps = PropsWithChildren<{
  theme?: UITheme;
  config?: UIConfig;
  toastPlacement?: ToastPlacement;
  /** Default Lucide stroke weight for this application. */
  iconStrokeWidth?: number;
}>;

export function UIProvider({
  children,
  theme = 'light',
  config = uiConfig,
  toastPlacement,
  iconStrokeWidth = DEFAULT_ICON_STROKE_WIDTH,
}: UIProviderProps) {
  return (
    <TamaguiProvider config={config} defaultTheme={theme}>
      <FontLoader>
        <ScrollbarStyle />
        <CursorStyle />
        <FocusModality />
        <IconStrokeContext.Provider value={iconStrokeWidth}>
          <OnboardingProvider>
            <AppToasts placement={toastPlacement}>{children}</AppToasts>
          </OnboardingProvider>
        </IconStrokeContext.Provider>
      </FontLoader>
    </TamaguiProvider>
  );
}
