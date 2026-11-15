import { translateUi, uiI18n, useUiLanguage } from '../../shared/lib';
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { completeDisplayTransition, getAppearanceTheme, subscribeAppearanceTheme } from '../../shared/platform';
import { ToastNotice, Button, Spinner, Text, YStack, UIProvider, createDesktopUIConfig } from '@di/ui';
import { desktopFontCSS, DesktopPresentation } from '@di/ui/desktop.web';
import { observeClientErrors } from '@repo/shared/api';
import type { AppConfig } from '@repo/shared/config';
import { I18nProvider } from '@repo/shared/i18n';
import { createPlatformRuntime, type PlatformRuntime } from './platform-runtime';

const RuntimeContext = createContext<PlatformRuntime | null>(null);
const desktopUIConfig = createDesktopUIConfig();

export function AppProviders({ children, config }: PropsWithChildren<{ config: AppConfig }>) {
  const language = useUiLanguage();
  // Shared components subscribe to the i18n instance; the extension store stays the source of truth.
  useEffect(() => {
    void uiI18n.changeLanguage(language);
  }, [language]);
  const theme = useSyncExternalStore(subscribeAppearanceTheme, getAppearanceTheme);
  const [runtime] = useState(() => createPlatformRuntime(config));
  useEffect(() => runtime.updates.connect(), [runtime]);
  useEffect(() => observeClientErrors(runtime.telemetry, window), [runtime]);
  const remembered = runtime.rememberedSession!;
  const startup = useSyncExternalStore(remembered.store.subscribe, remembered.store.getState);
  const [displayError, setDisplayError] = useState(false);
  const finishDisplay = () => {
    void completeDisplayTransition().then(
      () => setDisplayError(false),
      () => setDisplayError(true),
    );
  };
  useEffect(() => {
    if (startup.status === 'ready') void completeDisplayTransition().catch(() => setDisplayError(true));
  }, [startup.status]);
  useEffect(() => {
    remembered.connect();
    runtime.signIn.connect();
    runtime.recovery.connect();
    return () => {
      remembered.disconnect();
      runtime.signIn.dispose();
      runtime.recovery.dispose();
      runtime.resources.disposeWorkflows();
      void runtime.resources.cleanup();
    };
  }, [runtime, remembered]);
  return (
    <I18nProvider i18n={uiI18n}>
      <UIProvider toastPlacement="bottom-right" theme={theme} config={desktopUIConfig}>
        <style>{desktopFontCSS}</style>
        <DesktopPresentation density="comfortable">
          <QueryClientProvider client={runtime.queryClient}>
            <RuntimeContext.Provider value={runtime}>
              {startup.status === 'ready' ? (
                <>
                  {displayError && (
                    <ToastNotice tone="error" action={{ label: translateUi('Thử lại'), onPress: finishDisplay }}>
                      {translateUi('Chưa đóng được thanh bên. Hãy thử lại.')}
                    </ToastNotice>
                  )}
                  {children}
                </>
              ) : (
                <YStack flex={1} minHeight={240} padding="$lg" gap="$md" alignItems="center" justifyContent="center">
                  {startup.status === 'restoring' ? (
                    <>
                      <Spinner />
                      <Text>{translateUi('Đang khôi phục phiên đăng nhập…')}</Text>
                    </>
                  ) : (
                    <>
                      <ToastNotice tone="error">
                        {translateUi(
                          'Chưa thể khôi phục hoặc lưu phiên đăng nhập. Vui lòng kiểm tra kết nối và thử lại.',
                        )}
                      </ToastNotice>
                      <Button onPress={() => void remembered.restore()}>{translateUi('Thử lại')}</Button>
                      <Button intent="outline" onPress={() => void remembered.discard().catch(runtime.reportError)}>
                        {translateUi('Dùng tài khoản khác')}
                      </Button>
                    </>
                  )}
                </YStack>
              )}
            </RuntimeContext.Provider>
          </QueryClientProvider>
        </DesktopPresentation>
      </UIProvider>
    </I18nProvider>
  );
}

export function useAppRuntime(): PlatformRuntime {
  const runtime = useContext(RuntimeContext);
  if (!runtime) throw new Error('AppProviders must wrap the application');
  return runtime;
}
