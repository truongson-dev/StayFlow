import { createContext, useContext, useEffect, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  Spinner,
  SvgAsset,
  Text,
  YStack,
  UIProvider,
  createMobileUIConfig,
  diidCompanyRoundAsset,
} from '../../shared/mobile-ui';
import type { AppConfig } from '@repo/shared/config';
import { I18nProvider } from '@repo/shared/i18n';
import {
  getAppearanceTheme,
  subscribeAppearanceTheme,
  hydrateAppearanceTheme,
  getAppLanguage,
  subscribeAppLanguage,
  hydrateAppLanguage,
  nameStaffChannel,
  observeNativeErrors,
} from '../../shared/platform';
import { useMobileText } from '../../shared/lib';
import { createPlatformRuntime, type PlatformRuntime } from './platform-runtime';
import { mobileI18n, translateApp } from './i18n';
import { SystemAppearance } from './system-appearance';

const RuntimeContext = createContext<PlatformRuntime | null>(null);
const mobileUIConfig = createMobileUIConfig();

export function AppProviders({ children, config }: PropsWithChildren<{ config: AppConfig }>) {
  const [runtime] = useState(() => createPlatformRuntime(config));
  const [installationAttempt, setInstallationAttempt] = useState(0);
  const [installationError, setInstallationError] = useState<unknown>(null);
  const theme = useSyncExternalStore(subscribeAppearanceTheme, getAppearanceTheme);
  const language = useSyncExternalStore(subscribeAppLanguage, getAppLanguage);
  // The saved language is read before screens render so they never flash the device language.
  const [languageReady, setLanguageReady] = useState(false);
  useEffect(() => {
    void hydrateAppearanceTheme().catch(runtime.reportError);
    void hydrateAppLanguage()
      .catch(runtime.reportError)
      .finally(() => setLanguageReady(true));
  }, [runtime]);
  // The platform store is the source of truth; the i18n instance and Android channel follow it.
  useEffect(() => {
    void mobileI18n.changeLanguage(language);
    void nameStaffChannel(translateApp('Thông báo nhân viên')).catch(runtime.reportError);
  }, [runtime, language]);
  useEffect(() => runtime.updates.connect(), [runtime]);
  useEffect(() => observeNativeErrors(runtime.telemetry), [runtime]);
  const remembered = runtime.rememberedSession!;
  const startup = useSyncExternalStore(remembered.store.subscribe, remembered.store.getState);
  useEffect(() => {
    let active = true;
    let connected = false;
    let appState: ReturnType<typeof AppState.addEventListener> | undefined;
    void runtime.prepareInstallation().then(
      () => {
        if (!active) return;
        setInstallationError(null);
        remembered.connect();
        focusManager.setFocused(AppState.currentState === 'active');
        appState = AppState.addEventListener('change', (state) => {
          focusManager.setFocused(state === 'active');
        });
        runtime.signIn.connect();
        runtime.recovery.connect();
        connected = true;
      },
      (error) => {
        if (!active) return;
        runtime.reportError(error);
        setInstallationError(error);
      },
    );
    return () => {
      active = false;
      if (!connected) return;
      remembered.disconnect();
      appState?.remove();
      runtime.signIn.dispose();
      runtime.recovery.dispose();
      runtime.resources.disposeWorkflows();
      void runtime.resources.cleanup();
    };
  }, [runtime, remembered, installationAttempt]);
  const installationFailed = installationError !== null;
  return (
    <I18nProvider i18n={mobileI18n}>
      <UIProvider toastPlacement="top" config={mobileUIConfig} theme={theme}>
        <SystemAppearance theme={theme} themes={mobileUIConfig.themes} onError={runtime.reportError} />
        <QueryClientProvider client={runtime.queryClient}>
          <RuntimeContext.Provider value={runtime}>
            {!installationFailed && startup.status === 'ready' && languageReady ? (
              children
            ) : (
              <StartupStatus
                restoring={!installationFailed && startup.status !== 'error'}
                onRetry={
                  installationFailed
                    ? () => setInstallationAttempt((attempt) => attempt + 1)
                    : () => void remembered.restore()
                }
                onDiscard={installationFailed ? undefined : () => void remembered.discard().catch(runtime.reportError)}
              />
            )}
          </RuntimeContext.Provider>
        </QueryClientProvider>
      </UIProvider>
    </I18nProvider>
  );
}

function StartupStatus({
  restoring,
  onRetry,
  onDiscard,
}: {
  restoring: boolean;
  onRetry: () => void;
  onDiscard?: () => void;
}) {
  const { t } = useMobileText();
  return (
    <YStack
      flex={1}
      minHeight={240}
      backgroundColor="$background"
      padding="$lg"
      gap="$md"
      alignItems="center"
      justifyContent="center"
    >
      {/* The brand the login screen shows, so a blocked start still reads as StayFlow (R7-android-01). */}
      <YStack alignItems="center" gap={8} paddingBottom="$sm">
        <SvgAsset asset={diidCompanyRoundAsset} width={56} height={56} label="StayFlow" />
        <Text fontSize={20} lineHeight={26} fontWeight="600">
          StayFlow
        </Text>
      </YStack>
      {restoring ? (
        <>
          <Spinner />
          <Text>{t('Đang khôi phục phiên đăng nhập…')}</Text>
        </>
      ) : (
        <>
          {/* The error detail and retry live in a lasting toast; the muted line keeps the screen explaining itself
              after the toast is dismissed (R7-android-01). */}
          <ToastNotice tone="error" action={{ label: t('Thử lại'), onPress: onRetry }}>
            {t('Chưa thể khôi phục hoặc lưu phiên đăng nhập. Vui lòng kiểm tra kết nối và thử lại.')}
          </ToastNotice>
          <Text muted textAlign="center" maxWidth={320}>
            {t('Chưa kết nối được máy chủ để khôi phục phiên đăng nhập.')}
          </Text>
          <Button onPress={onRetry}>{t('Thử lại')}</Button>
          {onDiscard ? (
            <Button intent="outline" onPress={onDiscard}>
              {t('Dùng tài khoản khác')}
            </Button>
          ) : null}
        </>
      )}
    </YStack>
  );
}

export function useAppRuntime(): PlatformRuntime {
  const runtime = useContext(RuntimeContext);
  if (!runtime) throw new Error('AppProviders must wrap the application');
  return runtime;
}
